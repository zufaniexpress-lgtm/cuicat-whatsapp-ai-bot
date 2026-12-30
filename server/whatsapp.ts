import fs from 'fs';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeWASocket,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import { AUTH_DIR, BotStore, jidToPhone, normalizePhoneNumber } from './store.ts';
import { GeminiService, type MediaPayload } from './gemini.ts';
import { detectLanguage } from './language.ts';
import type { MediaKind, WhatsAppState, WsEvent } from './types.ts';

const MAX_MEDIA_BYTES = 12 * 1024 * 1024; // 12 MB safety cap
const MAX_RECONNECT_DELAY_MS = 30_000;

interface UnwrappedMessageResult {
  text: string;
  mediaKind: MediaKind;
  mimeType?: string;
  fileName?: string;
  downloadable: boolean;
}

function unwrapMessageContent(msg: WAMessage): Record<string, unknown> | null {
  let content = msg.message as Record<string, unknown> | undefined;
  if (!content) return null;
  for (let i = 0; i < 4; i++) {
    const ephemeral = content.ephemeralMessage as { message?: Record<string, unknown> } | undefined;
    const viewOnce = content.viewOnceMessage as { message?: Record<string, unknown> } | undefined;
    const viewOnceV2 = content.viewOnceMessageV2 as { message?: Record<string, unknown> } | undefined;
    const viewOnceV2Ext = content.viewOnceMessageV2Extension as { message?: Record<string, unknown> } | undefined;
    const next = ephemeral?.message || viewOnce?.message || viewOnceV2?.message || viewOnceV2Ext?.message;
    if (next) {
      content = next;
    } else {
      break;
    }
  }
  return content;
}

function extractMessageDetails(msg: WAMessage): UnwrappedMessageResult | null {
  const content = unwrapMessageContent(msg);
  if (!content) return null;

  if (typeof content.conversation === 'string') {
    return { text: content.conversation, mediaKind: 'text', downloadable: false };
  }

  const extended = content.extendedTextMessage as { text?: string } | undefined;
  if (typeof extended?.text === 'string') {
    return { text: extended.text, mediaKind: 'text', downloadable: false };
  }

  const image = content.imageMessage as { caption?: string; mimetype?: string } | undefined;
  if (image) {
    return {
      text: image.caption || '',
      mediaKind: 'image',
      mimeType: image.mimetype || 'image/jpeg',
      downloadable: true,
    };
  }

  const doc = content.documentMessage as { caption?: string; mimetype?: string; fileName?: string } | undefined;
  if (doc) {
    return {
      text: doc.caption || '',
      mediaKind: 'document',
      mimeType: doc.mimetype || 'application/octet-stream',
      fileName: doc.fileName || 'document',
      downloadable: true,
    };
  }

  const audio = content.audioMessage as { mimetype?: string } | undefined;
  if (audio) {
    return {
      text: '',
      mediaKind: 'audio',
      mimeType: audio.mimetype || 'audio/ogg',
      downloadable: true,
    };
  }

  const video = content.videoMessage as { caption?: string; mimetype?: string } | undefined;
  if (video) {
    return {
      text: video.caption || '',
      mediaKind: 'video',
      mimeType: video.mimetype || 'video/mp4',
      downloadable: false,
    };
  }

  if (content.stickerMessage) {
    return { text: '', mediaKind: 'sticker', downloadable: false };
  }

  const btnResp = content.buttonsResponseMessage as { selectedDisplayText?: string } | undefined;
  if (btnResp?.selectedDisplayText) {
    return { text: btnResp.selectedDisplayText, mediaKind: 'text', downloadable: false };
  }

  const listResp = content.listResponseMessage as { title?: string } | undefined;
  if (listResp?.title) {
    return { text: listResp.title, mediaKind: 'text', downloadable: false };
  }

  return null;
}

export class WhatsAppManager {
  private sock: WASocket | null = null;
  private store: BotStore;
  private gemini: GeminiService;
  private broadcast: (event: WsEvent) => void;
  private logger = pino({ level: 'silent' });
  private state: WhatsAppState;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manualDisconnect = false;
  private startingPromise: Promise<void> | null = null;
  private baileysVersionString = 'auto';
  private chatQueues = new Map<string, Promise<void>>();
  private activeConnectionId = 0;

  constructor(store: BotStore, gemini: GeminiService, broadcast: (event: WsEvent) => void) {
    this.store = store;
    this.gemini = gemini;
    this.broadcast = broadcast;
    this.state = {
      status: 'idle',
      qrDataUrl: null,
      qrUpdatedAt: null,
      phoneNumber: null,
      pushName: null,
      jid: null,
      connectedAt: null,
      lastDisconnectReason: null,
      reconnectAttempt: 0,
      hasSavedSession: store.getAuthDirStats().hasCreds,
      lastError: null,
    };
  }

  public getState(): WhatsAppState {
    this.state.hasSavedSession = this.store.getAuthDirStats().hasCreds;
    return { ...this.state };
  }

  public getBaileysVersionString(): string {
    return this.baileysVersionString;
  }

  private emitState(patch: Partial<WhatsAppState>): void {
    this.state = {
      ...this.state,
      ...patch,
      hasSavedSession: this.store.getAuthDirStats().hasCreds,
    };
    this.broadcast({ type: 'whatsapp:status', payload: { ...this.state } });
  }

  private log(level: 'info' | 'success' | 'warn' | 'error', message: string, detail?: string): void {
    const entry = this.store.addLog(level, 'whatsapp', message, detail);
    this.broadcast({ type: 'log:new', payload: entry });
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private teardownSocket(): void {
    this.activeConnectionId += 1;
    if (this.sock) {
      const old = this.sock;
      this.sock = null;
      try {
        old.ev.removeAllListeners('connection.update');
        old.ev.removeAllListeners('creds.update');
        old.ev.removeAllListeners('messages.upsert');
        old.end(undefined);
      } catch {
        // Ignore errors while tearing down a stale socket
      }
    }
  }

  public async connect(): Promise<void> {
    if (this.startingPromise) {
      return this.startingPromise;
    }
    this.manualDisconnect = false;
    this.clearReconnectTimer();

    this.startingPromise = this.initSocket().finally(() => {
      this.startingPromise = null;
    });
    return this.startingPromise;
  }

  private async initSocket(): Promise<void> {
    this.teardownSocket();
    const connId = this.activeConnectionId;

    this.emitState({
      status: 'starting',
      lastError: null,
      qrDataUrl: null,
    });
    this.log('info', this.store.getAuthDirStats().hasCreds ? 'Restoring saved WhatsApp session...' : 'Starting new WhatsApp Web session for QR pairing...');

    try {
      if (!fs.existsSync(AUTH_DIR)) {
        fs.mkdirSync(AUTH_DIR, { recursive: true });
      }

      const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

      let waVersion: [number, number, number] | undefined;
      try {
        const fetched = await fetchLatestBaileysVersion();
        waVersion = fetched.version;
        this.baileysVersionString = fetched.version.join('.');
      } catch {
        this.log('warn', 'Could not fetch latest WhatsApp Web version; using bundled Baileys default.');
      }

      if (connId !== this.activeConnectionId) return;

      const sock = makeWASocket({
        ...(waVersion ? { version: waVersion } : {}),
        auth: authState,
        logger: this.logger,
        browser: Browsers.ubuntu('CUICAT Bot'),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        generateHighQualityLinkPreview: false,
        connectTimeoutMs: 60_000,
        keepAliveIntervalMs: 30_000,
        defaultQueryTimeoutMs: 60_000,
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch (err) {
          this.log('error', 'Failed to persist WhatsApp auth credentials.', err instanceof Error ? err.message : String(err));
        }
      });

      sock.ev.on('connection.update', async (update) => {
        if (connId !== this.activeConnectionId) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            const qrDataUrl = await QRCode.toDataURL(qr, {
              width: 320,
              margin: 2,
              errorCorrectionLevel: 'M',
              color: {
                dark: '#0F172A',
                light: '#FFFFFF',
              },
            });
            this.emitState({
              status: 'qr_ready',
              qrDataUrl,
              qrUpdatedAt: Date.now(),
              lastError: null,
            });
            this.log('info', 'Fresh WhatsApp QR code generated. Scan from WhatsApp > Linked Devices.');
          } catch (err) {
            this.log('error', 'Failed to render QR code image.', err instanceof Error ? err.message : String(err));
          }
        }

        if (connection === 'connecting') {
          // Preserve visible QR if user hasn't finished scanning yet
          if (this.state.status !== 'qr_ready') {
            this.emitState({ status: 'connecting', lastError: null });
          }
        }

        if (connection === 'open') {
          const userJid = sock.user?.id || null;
          const phoneNumber = userJid ? jidToPhone(userJid) : null;
          const pushName = sock.user?.name || null;

          this.emitState({
            status: 'connected',
            qrDataUrl: null,
            qrUpdatedAt: null,
            jid: userJid,
            phoneNumber,
            pushName,
            connectedAt: Date.now(),
            reconnectAttempt: 0,
            lastDisconnectReason: null,
            lastError: null,
          });
          this.log(
            'success',
            `WhatsApp connected${phoneNumber ? ` (+${phoneNumber})` : ''}.`,
            pushName ? `Account: ${pushName}` : undefined
          );
        }

        if (connection === 'close') {
          const errorObj = lastDisconnect?.error as { output?: { statusCode?: number }; message?: string } | undefined;
          const statusCode = errorObj?.output?.statusCode;
          const reasonLabel = this.describeDisconnectCode(statusCode, errorObj?.message);

          if (this.manualDisconnect) {
            this.emitState({
              status: 'disconnected',
              qrDataUrl: null,
              lastDisconnectReason: 'Disconnected manually from dashboard',
            });
            this.log('info', 'WhatsApp disconnected manually. Saved session preserved.');
            return;
          }

          if (statusCode === DisconnectReason.loggedOut) {
            this.emitState({
              status: 'logged_out',
              qrDataUrl: null,
              phoneNumber: null,
              pushName: null,
              jid: null,
              connectedAt: null,
              lastDisconnectReason: reasonLabel,
              lastError: 'WhatsApp session was logged out from your phone. Click "Reset & New QR" to scan again.',
            });
            this.log('warn', 'WhatsApp session logged out.', reasonLabel);
            return;
          }

          if (statusCode === DisconnectReason.connectionReplaced) {
            this.emitState({
              status: 'disconnected',
              qrDataUrl: null,
              lastDisconnectReason: reasonLabel,
              lastError: 'Connection was replaced by another WhatsApp Web session. Click Reconnect to take over.',
            });
            this.log('warn', 'WhatsApp connection replaced by another session.', reasonLabel);
            return;
          }

          if (statusCode === DisconnectReason.badSession) {
            this.emitState({
              status: 'error',
              qrDataUrl: null,
              lastDisconnectReason: reasonLabel,
              lastError: 'Saved session appears corrupted. Click "Reset & New QR" to relink cleanly.',
            });
            this.log('error', 'Bad WhatsApp session detected.', reasonLabel);
            return;
          }

          if (statusCode === DisconnectReason.restartRequired) {
            this.emitState({
              status: 'reconnecting',
              qrDataUrl: null,
              lastDisconnectReason: 'WhatsApp requested quick restart after pairing',
            });
            this.log('info', 'WhatsApp pairing complete — completing reconnect handshake...');
            this.scheduleReconnect(800);
            return;
          }

          // Transient network/timeout close -> exponential backoff auto-reconnect
          const attempt = this.state.reconnectAttempt + 1;
          const delayMs = Math.min(2000 * Math.pow(1.6, Math.min(attempt - 1, 6)), MAX_RECONNECT_DELAY_MS);
          this.emitState({
            status: 'reconnecting',
            reconnectAttempt: attempt,
            lastDisconnectReason: reasonLabel,
          });
          this.log('warn', `WhatsApp disconnected (${reasonLabel}). Auto-reconnecting in ${Math.round(delayMs / 1000)}s (attempt ${attempt})...`);
          this.scheduleReconnect(delayMs);
        }
      });

      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (connId !== this.activeConnectionId) return;
        if (type !== 'notify') return;

        for (const msg of messages) {
          const jid = msg.key.remoteJid;
          if (!jid) continue;
          const prev = this.chatQueues.get(jid) ?? Promise.resolve();
          const next = prev
            .then(() => this.handleIncomingMessage(msg, sock))
            .catch((err) => {
              this.log('error', 'Error processing incoming message.', err instanceof Error ? err.message : String(err));
            });
          this.chatQueues.set(jid, next);
          next.finally(() => {
            if (this.chatQueues.get(jid) === next) {
              this.chatQueues.delete(jid);
            }
          });
        }
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.emitState({
        status: 'error',
        lastError: message,
      });
      this.log('error', 'Failed to initialize WhatsApp connection.', message);
    }
  }

  private scheduleReconnect(delayMs: number): void {
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      if (!this.manualDisconnect) {
        this.connect().catch(() => {});
      }
    }, delayMs);
  }

  private describeDisconnectCode(code?: number, fallback?: string): string {
    switch (code) {
      case DisconnectReason.loggedOut:
        return 'Logged out (401)';
      case DisconnectReason.forbidden:
        return 'Access forbidden (403)';
      case DisconnectReason.connectionLost:
        return 'Connection lost / timed out (408)';
      case DisconnectReason.multideviceMismatch:
        return 'Multi-device mismatch (411)';
      case DisconnectReason.connectionClosed:
        return 'Connection closed (428)';
      case DisconnectReason.connectionReplaced:
        return 'Replaced by another session (440)';
      case DisconnectReason.badSession:
        return 'Corrupted session (500)';
      case DisconnectReason.unavailableService:
        return 'WhatsApp service unavailable (503)';
      case DisconnectReason.restartRequired:
        return 'Restart required (515)';
      default:
        return fallback ? `${fallback}${code ? ` (${code})` : ''}` : `Code ${code ?? 'unknown'}`;
    }
  }

  public async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.teardownSocket();
    this.emitState({
      status: 'disconnected',
      qrDataUrl: null,
      lastDisconnectReason: 'Disconnected manually from dashboard',
      lastError: null,
      reconnectAttempt: 0,
    });
    this.log('info', 'WhatsApp disconnected manually. Session credentials kept for fast reconnect.');
  }

  public async logoutAndReset(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();

    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {
        // Proceed with local cleanup even if socket already closed
      }
    }
    this.teardownSocket();

    // Safely wipe auth_info_baileys contents inside AUTH_DIR boundary
    try {
      const resolvedAuth = path.resolve(AUTH_DIR);
      if (fs.existsSync(resolvedAuth)) {
        for (const entry of fs.readdirSync(resolvedAuth)) {
          const target = path.resolve(resolvedAuth, entry);
          if (target.startsWith(resolvedAuth + path.sep)) {
            fs.rmSync(target, { recursive: true, force: true });
          }
        }
      }
    } catch (err) {
      this.log('error', 'Failed to clear saved WhatsApp credentials.', err instanceof Error ? err.message : String(err));
    }

    this.store.clearWelcomed();
    this.emitState({
      status: 'disconnected',
      qrDataUrl: null,
      phoneNumber: null,
      pushName: null,
      jid: null,
      connectedAt: null,
      reconnectAttempt: 0,
      lastDisconnectReason: 'Session cleared',
      lastError: null,
    });
    this.log('info', 'Cleared saved WhatsApp session. Generating fresh QR code...');

    await this.connect();
  }

  public async shutdown(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.teardownSocket();
  }

  private isContactAllowed(jid: string, altJid?: string): boolean {
    const settings = this.store.getSettings();
    const isGroup = jid.endsWith('@g.us');
    if (isGroup) return !settings.ignoreGroups;

    if (settings.restrictionMode === 'all') return true;

    const candidates = new Set<string>();
    const p1 = jidToPhone(jid);
    if (p1) candidates.add(p1);
    if (altJid) {
      const p2 = jidToPhone(altJid);
      if (p2) candidates.add(p2);
    }

    const list =
      settings.restrictionMode === 'allowlist' ? settings.allowedNumbers : settings.blockedNumbers;
    const normalizedList = list.map(normalizePhoneNumber).filter(Boolean);

    const matched = normalizedList.some((num) => {
      for (const candidate of candidates) {
        if (candidate === num || candidate.endsWith(num) || num.endsWith(candidate)) {
          return true;
        }
      }
      return false;
    });

    if (settings.restrictionMode === 'allowlist') return matched;
    return !matched;
  }

  private async handleIncomingMessage(msg: WAMessage, sock: WASocket): Promise<void> {
    const jid = msg.key.remoteJid;
    if (!jid) return;
    if (jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return;
    if (msg.key.fromMe) return;

    const details = extractMessageDetails(msg);
    if (!details) return;

    const settings = this.store.getSettings();
    const isGroup = jid.endsWith('@g.us');
    if (isGroup && settings.ignoreGroups) return;

    const altJid = (msg.key as { remoteJidAlt?: string }).remoteJidAlt;
    const pushName = msg.pushName || undefined;
    const displayText =
      details.text.trim() ||
      (details.mediaKind === 'image'
        ? '[Image]'
        : details.mediaKind === 'document'
          ? `[Document: ${details.fileName || 'file'}]`
          : details.mediaKind === 'audio'
            ? '[Voice message]'
            : details.mediaKind === 'video'
              ? '[Video]'
              : details.mediaKind === 'sticker'
                ? '[Sticker]'
                : '');

    if (!displayText) return;

    const detectedLanguage = detectLanguage(details.text);
    const existingConv = this.store.getConversation(jid);
    const priorHistory = existingConv ? existingConv.messages.slice(-settings.maxContextMessages) : [];

    const { message: inboundMsg, conversation } = this.store.addMessage({
      jid,
      contactName: pushName,
      waMessageId: msg.key.id || undefined,
      direction: 'inbound',
      sender: 'contact',
      text: displayText,
      mediaKind: details.mediaKind,
      mediaMimeType: details.mimeType,
      mediaFileName: details.fileName,
      language: detectedLanguage,
      status: 'received',
    });

    this.broadcast({ type: 'conversation:upsert', payload: conversation });
    this.broadcast({ type: 'message:new', payload: inboundMsg });

    // Check contact restrictions before sending welcome or AI reply
    if (!this.isContactAllowed(jid, altJid)) {
      this.log('info', `Ignored message from restricted contact (${conversation.name}).`, `Mode: ${settings.restrictionMode}`);
      return;
    }

    // One-time welcome message for new contacts
    if (settings.welcomeEnabled && settings.welcomeMessage.trim() && !isGroup && !this.store.hasWelcomed(jid)) {
      try {
        await sock.sendMessage(jid, { text: settings.welcomeMessage.trim() });
        this.store.markWelcomed(jid);
        const welcomed = this.store.addMessage({
          jid,
          direction: 'outbound',
          sender: 'system',
          text: settings.welcomeMessage.trim(),
          mediaKind: 'text',
          language: detectLanguage(settings.welcomeMessage),
          status: 'sent',
        });
        this.broadcast({ type: 'conversation:upsert', payload: welcomed.conversation });
        this.broadcast({ type: 'message:new', payload: welcomed.message });
        this.log('info', `Sent welcome message to ${conversation.name}.`);
      } catch (err) {
        this.log('error', `Failed to send welcome message to ${conversation.name}.`, err instanceof Error ? err.message : String(err));
      }
    }

    // Stop if AI is globally paused or paused for this specific chat
    if (!settings.aiEnabled) return;
    if (conversation.aiPaused) {
      this.log('info', `AI paused for ${conversation.name} — waiting for manual reply.`);
      return;
    }

    // Skip media-only messages if user disabled media auto-replies
    if (details.mediaKind !== 'text' && !details.text.trim() && !settings.autoReplyMedia) {
      return;
    }

    // Unsupported heavy media without caption
    if ((details.mediaKind === 'video' || details.mediaKind === 'sticker') && !details.text.trim()) {
      return;
    }

    if (!this.gemini.isConfigured()) {
      this.log('warn', 'Skipped AI reply because GEMINI_API_KEY is not configured on the server.');
      return;
    }

    // Download media payload when present and supported
    let mediaPayload: MediaPayload | undefined;
    if (details.downloadable && (details.mediaKind === 'image' || details.mediaKind === 'document' || details.mediaKind === 'audio')) {
      try {
        const buffer = await downloadMediaMessage(
          msg,
          'buffer',
          {},
          {
            logger: this.logger,
            reuploadRequest: sock.updateMediaMessage,
          }
        );
        if (Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= MAX_MEDIA_BYTES) {
          mediaPayload = {
            kind: details.mediaKind,
            mimeType: details.mimeType || 'application/octet-stream',
            base64Data: buffer.toString('base64'),
            fileName: details.fileName,
          };
        } else if (Buffer.isBuffer(buffer) && buffer.length > MAX_MEDIA_BYTES) {
          this.log('warn', `Skipped oversized ${details.mediaKind} from ${conversation.name} (>12MB).`);
        }
      } catch (err) {
        this.log('warn', `Could not download ${details.mediaKind} from ${conversation.name}.`, err instanceof Error ? err.message : String(err));
      }
    }

    try {
      await sock.sendPresenceUpdate('composing', jid).catch(() => {});
      if (settings.replyDelayMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(settings.replyDelayMs, 5000)));
      }

      const replyText = await this.gemini.generateReply({
        settings,
        history: priorHistory,
        incomingText: details.text,
        detectedLanguage,
        media: mediaPayload,
      });

      const sent = await sock.sendMessage(jid, { text: replyText }, { quoted: msg });
      await sock.sendPresenceUpdate('paused', jid).catch(() => {});

      const outbound = this.store.addMessage({
        jid,
        waMessageId: sent?.key?.id || undefined,
        direction: 'outbound',
        sender: 'ai',
        text: replyText,
        mediaKind: 'text',
        language: detectLanguage(replyText),
        status: 'sent',
      });

      this.broadcast({ type: 'conversation:upsert', payload: outbound.conversation });
      this.broadcast({ type: 'message:new', payload: outbound.message });
      this.broadcast({ type: 'gemini:status', payload: this.gemini.getStatus(settings.geminiModel) });
      this.log('success', `AI replied to ${conversation.name} (${detectedLanguage === 'sw' ? 'Kiswahili' : detectedLanguage === 'en' ? 'English' : 'Auto'}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await sock.sendPresenceUpdate('paused', jid).catch(() => {});
      const logEntry = this.store.addLog('error', 'gemini', `AI reply failed for ${conversation.name}.`, message);
      this.broadcast({ type: 'log:new', payload: logEntry });
      this.broadcast({ type: 'gemini:status', payload: this.gemini.getStatus(settings.geminiModel) });
    }
  }

  public async sendManualMessage(jid: string, text: string) {
    if (!this.sock || this.state.status !== 'connected') {
      throw new Error('WhatsApp is not connected. Scan the QR code first.');
    }
    const cleanText = text.trim();
    if (!cleanText) {
      throw new Error('Message text cannot be empty.');
    }

    const sent = await this.sock.sendMessage(jid, { text: cleanText });
    const result = this.store.addMessage({
      jid,
      waMessageId: sent?.key?.id || undefined,
      direction: 'outbound',
      sender: 'human',
      text: cleanText,
      mediaKind: 'text',
      language: detectLanguage(cleanText),
      status: 'sent',
    });

    this.broadcast({ type: 'conversation:upsert', payload: result.conversation });
    this.broadcast({ type: 'message:new', payload: result.message });
    this.log('info', `Sent manual reply to ${result.conversation.name}.`);
    return result;
  }

  public async sendSelfTestMessage(): Promise<{ sentTo: string; message: string }> {
    if (!this.sock || this.state.status !== 'connected' || !this.state.phoneNumber) {
      throw new Error('WhatsApp is not connected yet. Scan the QR code first.');
    }
    const targetJid = `${this.state.phoneNumber}@s.whatsapp.net`;
    const testText =
      'CUICAT WhatsApp AI Bot is connected and responding! Bot imeunganishwa kikamilifu.';
    await this.sendManualMessage(targetJid, testText);
    return { sentTo: `+${this.state.phoneNumber}`, message: testText };
  }
}
