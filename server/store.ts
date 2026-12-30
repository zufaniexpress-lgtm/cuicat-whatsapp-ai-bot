import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  BotSettings,
  ChatMessage,
  Conversation,
  DetectedLanguage,
  LogCategory,
  LogEntry,
  LogLevel,
} from './types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const AUTH_DIR = path.resolve(process.cwd(), 'auth_info_baileys');

const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const CONVERSATIONS_FILE = path.join(DATA_DIR, 'conversations.json');
const LOGS_FILE = path.join(DATA_DIR, 'logs.json');
const WELCOMED_FILE = path.join(DATA_DIR, 'welcomed.json');

const MAX_MESSAGES_PER_CHAT = 200;
const MAX_LOGS = 400;

export const DEFAULT_SETTINGS: BotSettings = {
  botName: 'CUICAT Assistant',
  aiEnabled: true,
  geminiModel: 'gemini-3.5-flash-lite',
  thinkingLevel: 'minimal',
  languageMode: 'auto',
  personality:
    'You are CUICAT, a helpful, warm, and clear WhatsApp AI assistant. Respond naturally, concisely, and respectfully. Use clean formatting suited for WhatsApp (short paragraphs, light bullet points only when helpful, no heavy markdown tables). Automatically match the customer language between Kiswahili and English. When someone writes in mixed Swahili/English (Sheng or code-switching), reply naturally in a friendly bilingual tone matching their lead.',
  welcomeEnabled: false,
  welcomeMessage:
    'Karibu! Hello and welcome. I am CUICAT, an automated assistant ready to help in Kiswahili or English. How can I assist you today?',
  restrictionMode: 'all',
  allowedNumbers: [],
  blockedNumbers: [],
  ignoreGroups: true,
  maxContextMessages: 12,
  replyDelayMs: 600,
  autoReplyMedia: true,
};

function ensureInsideDir(targetPath: string, baseDir: string): string {
  const resolved = path.resolve(targetPath);
  const resolvedBase = path.resolve(baseDir);
  if (resolved !== resolvedBase && !resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid file path boundary');
  }
  return resolved;
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  }
}

function atomicWriteJson(filePath: string, data: unknown): void {
  ensureDirectories();
  const safePath = ensureInsideDir(filePath, DATA_DIR);
  const tmpPath = `${safePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, safePath);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    const safePath = ensureInsideDir(filePath, DATA_DIR);
    if (!fs.existsSync(safePath)) return fallback;
    const raw = fs.readFileSync(safePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizePhoneNumber(input: string): string {
  return input.replace(/[^\d]/g, '');
}

export function jidToPhone(jid: string): string {
  if (!jid) return '';
  const userPart = jid.split('@')[0] || '';
  const stripped = userPart.split(':')[0] || userPart;
  return normalizePhoneNumber(stripped);
}

export class BotStore {
  private settings: BotSettings;
  private conversations: Map<string, Conversation>;
  private logs: LogEntry[];
  private welcomed: Set<string>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirtyConversations = false;
  private dirtyLogs = false;
  private dirtyWelcomed = false;

  constructor() {
    ensureDirectories();
    const loadedSettings = readJsonFile<Partial<BotSettings>>(SETTINGS_FILE, {});
    this.settings = { ...DEFAULT_SETTINGS, ...loadedSettings };

    // Guard against legacy or invalid model strings from older saved configs
    if (this.settings.geminiModel !== 'gemini-helium' && this.settings.geminiModel !== 'gemini-3.5-flash-lite') {
      this.settings.geminiModel = 'gemini-helium';
    }

    const loadedConversations = readJsonFile<Conversation[]>(CONVERSATIONS_FILE, []);
    this.conversations = new Map();
    for (const conv of loadedConversations) {
      if (conv && typeof conv.jid === 'string') {
        this.conversations.set(conv.jid, {
          ...conv,
          messages: Array.isArray(conv.messages) ? conv.messages.slice(-MAX_MESSAGES_PER_CHAT) : [],
        });
      }
    }

    const loadedLogs = readJsonFile<LogEntry[]>(LOGS_FILE, []);
    this.logs = Array.isArray(loadedLogs) ? loadedLogs.slice(-MAX_LOGS) : [];

    const loadedWelcomed = readJsonFile<string[]>(WELCOMED_FILE, []);
    this.welcomed = new Set(Array.isArray(loadedWelcomed) ? loadedWelcomed : []);
  }

  private scheduleFlush(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.flushNow();
    }, 350);
  }

  public flushNow(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      if (this.dirtyConversations) {
        atomicWriteJson(CONVERSATIONS_FILE, this.getConversations());
        this.dirtyConversations = false;
      }
      if (this.dirtyLogs) {
        atomicWriteJson(LOGS_FILE, this.logs.slice(-MAX_LOGS));
        this.dirtyLogs = false;
      }
      if (this.dirtyWelcomed) {
        atomicWriteJson(WELCOMED_FILE, Array.from(this.welcomed));
        this.dirtyWelcomed = false;
      }
    } catch (err) {
      console.error('[store] Failed to persist state:', err);
    }
  }

  public getSettings(): BotSettings {
    return {
      ...this.settings,
      allowedNumbers: [...this.settings.allowedNumbers],
      blockedNumbers: [...this.settings.blockedNumbers],
    };
  }

  public updateSettings(patch: Partial<BotSettings>): BotSettings {
    const next: BotSettings = {
      ...this.settings,
      ...patch,
    };
    if (patch.allowedNumbers) {
      next.allowedNumbers = Array.from(
        new Set(patch.allowedNumbers.map(normalizePhoneNumber).filter((n) => n.length >= 6))
      );
    }
    if (patch.blockedNumbers) {
      next.blockedNumbers = Array.from(
        new Set(patch.blockedNumbers.map(normalizePhoneNumber).filter((n) => n.length >= 6))
      );
    }
    this.settings = next;
    atomicWriteJson(SETTINGS_FILE, this.settings);
    return this.getSettings();
  }

  public getConversations(): Conversation[] {
    return Array.from(this.conversations.values()).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  }

  public getConversationSummary(jid: string): Omit<Conversation, 'messages'> | null {
    const conv = this.conversations.get(jid);
    if (!conv) return null;
    const { messages: _omit, ...summary } = conv;
    return summary;
  }

  public getConversation(jid: string): Conversation | null {
    return this.conversations.get(jid) ?? null;
  }

  public getOrCreateConversation(jid: string, name?: string): Conversation {
    let conv = this.conversations.get(jid);
    const isGroup = jid.endsWith('@g.us');
    const phone = isGroup ? '' : jidToPhone(jid);

    if (!conv) {
      conv = {
        jid,
        phone,
        name: name?.trim() || (isGroup ? 'WhatsApp Group' : phone ? `+${phone}` : jid),
        isGroup,
        aiPaused: false,
        language: 'unknown',
        unreadCount: 0,
        lastMessageText: '',
        lastMessageAt: Date.now(),
        messageCount: 0,
        messages: [],
      };
      this.conversations.set(jid, conv);
      this.dirtyConversations = true;
      this.scheduleFlush();
    } else if (name?.trim() && (conv.name.startsWith('+') || conv.name === conv.jid || conv.name === 'WhatsApp Group')) {
      conv.name = name.trim();
      this.dirtyConversations = true;
      this.scheduleFlush();
    }

    return conv;
  }

  public addMessage(params: {
    jid: string;
    contactName?: string;
    waMessageId?: string;
    direction: ChatMessage['direction'];
    sender: ChatMessage['sender'];
    text: string;
    mediaKind: ChatMessage['mediaKind'];
    mediaMimeType?: string;
    mediaFileName?: string;
    language: DetectedLanguage;
    status?: ChatMessage['status'];
    error?: string;
    timestamp?: number;
  }): { message: ChatMessage; conversation: Omit<Conversation, 'messages'> } {
    const conv = this.getOrCreateConversation(params.jid, params.contactName);

    // Idempotency guard for duplicate WhatsApp deliveries
    if (params.waMessageId) {
      const existing = conv.messages.find((m) => m.waMessageId === params.waMessageId);
      if (existing) {
        const { messages: _omit, ...summary } = conv;
        return { message: existing, conversation: summary };
      }
    }

    const message: ChatMessage = {
      id: crypto.randomUUID(),
      jid: params.jid,
      waMessageId: params.waMessageId,
      direction: params.direction,
      sender: params.sender,
      text: params.text,
      mediaKind: params.mediaKind,
      mediaMimeType: params.mediaMimeType,
      mediaFileName: params.mediaFileName,
      language: params.language,
      timestamp: params.timestamp ?? Date.now(),
      status: params.status ?? (params.direction === 'inbound' ? 'received' : 'sent'),
      error: params.error,
    };

    conv.messages.push(message);
    if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
      conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
    }

    conv.messageCount += 1;
    conv.lastMessageText =
      params.text.trim() ||
      (params.mediaKind !== 'text' ? `[${params.mediaKind}]` : '');
    conv.lastMessageAt = message.timestamp;

    if (params.direction === 'inbound') {
      conv.unreadCount += 1;
      if (params.language !== 'unknown') {
        conv.language = params.language;
      }
    }

    this.dirtyConversations = true;
    this.scheduleFlush();

    const { messages: _omit, ...summary } = conv;
    return { message, conversation: summary };
  }

  public setConversationAiPaused(jid: string, paused: boolean): Omit<Conversation, 'messages'> | null {
    const conv = this.conversations.get(jid);
    if (!conv) return null;
    conv.aiPaused = paused;
    this.dirtyConversations = true;
    this.scheduleFlush();
    const { messages: _omit, ...summary } = conv;
    return summary;
  }

  public markConversationRead(jid: string): Omit<Conversation, 'messages'> | null {
    const conv = this.conversations.get(jid);
    if (!conv) return null;
    if (conv.unreadCount === 0) {
      const { messages: _omit, ...summary } = conv;
      return summary;
    }
    conv.unreadCount = 0;
    this.dirtyConversations = true;
    this.scheduleFlush();
    const { messages: _omit, ...summary } = conv;
    return summary;
  }

  public clearConversation(jid: string): boolean {
    const deleted = this.conversations.delete(jid);
    if (deleted) {
      this.dirtyConversations = true;
      this.scheduleFlush();
    }
    return deleted;
  }

  public getTotalMessageCount(): number {
    let count = 0;
    for (const conv of this.conversations.values()) {
      count += conv.messages.length;
    }
    return count;
  }

  public hasWelcomed(jid: string): boolean {
    return this.welcomed.has(jid);
  }

  public markWelcomed(jid: string): void {
    this.welcomed.add(jid);
    this.dirtyWelcomed = true;
    this.scheduleFlush();
  }

  public clearWelcomed(): void {
    this.welcomed.clear();
    this.dirtyWelcomed = true;
    this.scheduleFlush();
  }

  public addLog(level: LogLevel, category: LogCategory, message: string, detail?: string): LogEntry {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      level,
      category,
      message,
      detail,
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs = this.logs.slice(-MAX_LOGS);
    }
    this.dirtyLogs = true;
    this.scheduleFlush();
    return entry;
  }

  public getLogs(): LogEntry[] {
    return [...this.logs];
  }

  public clearLogs(): void {
    this.logs = [];
    this.dirtyLogs = true;
    this.scheduleFlush();
  }

  public getAuthDirStats(): { exists: boolean; fileCount: number; hasCreds: boolean } {
    try {
      if (!fs.existsSync(AUTH_DIR)) {
        return { exists: false, fileCount: 0, hasCreds: false };
      }
      const files = fs.readdirSync(AUTH_DIR);
      return {
        exists: true,
        fileCount: files.length,
        hasCreds: files.includes('creds.json'),
      };
    } catch {
      return { exists: false, fileCount: 0, hasCreds: false };
    }
  }
}
