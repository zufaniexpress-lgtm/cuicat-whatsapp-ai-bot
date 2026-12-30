import 'dotenv/config';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { AUTH_DIR, BotStore, DATA_DIR, normalizePhoneNumber } from './server/store.ts';
import { GeminiService } from './server/gemini.ts';
import { WhatsAppManager } from './server/whatsapp.ts';
import type { DashboardSnapshot, ServerDiagnostics, WsEvent } from './server/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const store = new BotStore();
const gemini = new GeminiService(store.getSettings().geminiModel);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(event: WsEvent): void {
  const payload = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

const whatsapp = new WhatsAppManager(store, gemini, broadcast);

function buildDiagnostics(): ServerDiagnostics {
  const mem = process.memoryUsage();
  const authStats = store.getAuthDirStats();
  return {
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    memoryHeapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
    memoryHeapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
    port: PORT,
    wsClients: wss.clients.size,
    authDirExists: authStats.exists,
    authFilesCount: authStats.fileCount,
    dataDirPath: DATA_DIR,
    authDirPath: AUTH_DIR,
    conversationCount: store.getConversations().length,
    totalMessageCount: store.getTotalMessageCount(),
    logCount: store.getLogs().length,
    geminiConfigured: gemini.isConfigured(),
    baileysVersion: whatsapp.getBaileysVersionString(),
  };
}

function buildSnapshot(): DashboardSnapshot {
  const settings = store.getSettings();
  return {
    whatsapp: whatsapp.getState(),
    gemini: gemini.getStatus(settings.geminiModel),
    settings,
    conversations: store.getConversations(),
    logs: store.getLogs(),
    diagnostics: buildDiagnostics(),
  };
}

wss.on('connection', (socket) => {
  const snapshot = buildSnapshot();
  socket.send(JSON.stringify({ type: 'state:sync', payload: snapshot } satisfies WsEvent));
  broadcast({ type: 'diagnostics:update', payload: buildDiagnostics() });

  socket.on('close', () => {
    broadcast({ type: 'diagnostics:update', payload: buildDiagnostics() });
  });

  socket.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string };
      if (msg.type === 'ping') {
        socket.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      } else if (msg.type === 'sync') {
        socket.send(JSON.stringify({ type: 'state:sync', payload: buildSnapshot() } satisfies WsEvent));
      }
    } catch {
      // Ignore malformed client frames
    }
  });
});

// Validation schemas
const settingsPatchSchema = z.object({
  botName: z.string().trim().min(1).max(60).optional(),
  aiEnabled: z.boolean().optional(),
  geminiModel: z.enum(['gemini-helium', 'gemini-3.5-flash-lite']).optional(),
  thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
  languageMode: z.enum(['auto', 'en', 'sw']).optional(),
  personality: z.string().trim().min(10).max(4000).optional(),
  welcomeEnabled: z.boolean().optional(),
  welcomeMessage: z.string().trim().max(1500).optional(),
  restrictionMode: z.enum(['all', 'allowlist', 'blocklist']).optional(),
  allowedNumbers: z.array(z.string().max(40)).max(500).optional(),
  blockedNumbers: z.array(z.string().max(40)).max(500).optional(),
  ignoreGroups: z.boolean().optional(),
  maxContextMessages: z.number().int().min(0).max(30).optional(),
  replyDelayMs: z.number().int().min(0).max(5000).optional(),
  autoReplyMedia: z.boolean().optional(),
});

const sendMessageSchema = z.object({
  jid: z.string().trim().min(5).max(120),
  text: z.string().trim().min(1).max(4096),
});

const toggleAiSchema = z.object({
  aiPaused: z.boolean(),
});

const manualNumberSchema = z.object({
  phone: z.string().trim().min(6).max(30),
  text: z.string().trim().min(1).max(4096),
});

// API Routes
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    whatsappStatus: whatsapp.getState().status,
    geminiConfigured: gemini.isConfigured(),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.get('/api/state', (_req, res) => {
  res.json(buildSnapshot());
});

app.get('/api/diagnostics', (_req, res) => {
  res.json(buildDiagnostics());
});

app.post('/api/whatsapp/connect', async (_req, res) => {
  try {
    await whatsapp.connect();
    res.json({ ok: true, whatsapp: whatsapp.getState() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/whatsapp/disconnect', async (_req, res) => {
  try {
    await whatsapp.disconnect();
    res.json({ ok: true, whatsapp: whatsapp.getState() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/whatsapp/reset', async (_req, res) => {
  try {
    await whatsapp.logoutAndReset();
    res.json({ ok: true, whatsapp: whatsapp.getState() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/whatsapp/test-self', async (_req, res) => {
  try {
    const result = await whatsapp.sendSelfTestMessage();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/messages/send', async (req, res) => {
  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid message payload.' });
    return;
  }
  try {
    const result = await whatsapp.sendManualMessage(parsed.data.jid, parsed.data.text);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/messages/send-phone', async (req, res) => {
  const parsed = manualNumberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Provide a valid phone number and message.' });
    return;
  }
  const digits = normalizePhoneNumber(parsed.data.phone);
  if (digits.length < 7) {
    res.status(400).json({ ok: false, error: 'Phone number must include country code (digits only).' });
    return;
  }
  try {
    const result = await whatsapp.sendManualMessage(`${digits}@s.whatsapp.net`, parsed.data.text);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/conversations/:jid/read', (req, res) => {
  const jid = decodeURIComponent(req.params.jid);
  const summary = store.markConversationRead(jid);
  if (!summary) {
    res.status(404).json({ ok: false, error: 'Conversation not found.' });
    return;
  }
  broadcast({ type: 'conversation:upsert', payload: summary });
  res.json({ ok: true, conversation: summary });
});

app.patch('/api/conversations/:jid/ai', (req, res) => {
  const parsed = toggleAiSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid payload.' });
    return;
  }
  const jid = decodeURIComponent(req.params.jid);
  const summary = store.setConversationAiPaused(jid, parsed.data.aiPaused);
  if (!summary) {
    res.status(404).json({ ok: false, error: 'Conversation not found.' });
    return;
  }
  const entry = store.addLog(
    'info',
    'system',
    `${parsed.data.aiPaused ? 'Paused' : 'Resumed'} AI replies for ${summary.name}.`
  );
  broadcast({ type: 'conversation:upsert', payload: summary });
  broadcast({ type: 'log:new', payload: entry });
  res.json({ ok: true, conversation: summary });
});

app.delete('/api/conversations/:jid', (req, res) => {
  const jid = decodeURIComponent(req.params.jid);
  const removed = store.clearConversation(jid);
  if (!removed) {
    res.status(404).json({ ok: false, error: 'Conversation not found.' });
    return;
  }
  broadcast({ type: 'conversation:cleared', payload: { jid } });
  res.json({ ok: true });
});

app.get('/api/settings', (_req, res) => {
  res.json(store.getSettings());
});

app.patch('/api/settings', (req, res) => {
  const parsed = settingsPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      ok: false,
      error: parsed.error.issues[0]?.message || 'Invalid settings update.',
    });
    return;
  }
  const updated = store.updateSettings(parsed.data);
  const entry = store.addLog('info', 'system', 'Updated bot settings.');
  broadcast({ type: 'settings:updated', payload: updated });
  broadcast({ type: 'gemini:status', payload: gemini.getStatus(updated.geminiModel) });
  broadcast({ type: 'log:new', payload: entry });
  res.json({ ok: true, settings: updated, gemini: gemini.getStatus(updated.geminiModel) });
});

app.post('/api/gemini/test', async (_req, res) => {
  const settings = store.getSettings();
  const result = await gemini.testConnection(settings);
  const logEntry = store.addLog(
    result.ok ? 'success' : 'error',
    'gemini',
    result.ok
      ? `Gemini test succeeded (${result.latencyMs}ms · ${settings.geminiModel}).`
      : `Gemini test failed.`,
    result.ok ? result.replyPreview : result.error
  );
  broadcast({ type: 'gemini:status', payload: result.status });
  broadcast({ type: 'log:new', payload: logEntry });
  res.status(result.ok ? 200 : 400).json(result);
});

app.delete('/api/logs', (_req, res) => {
  store.clearLogs();
  broadcast({ type: 'logs:cleared' });
  res.json({ ok: true });
});

app.get('/api/export/history', (_req, res) => {
  const conversations = store.getConversations();
  const format = String(_req.query.format || 'json').toLowerCase();

  if (format === 'csv') {
    const rows: string[] = ['Timestamp,Contact,Phone,Direction,Sender,Language,Media,Message'];
    const esc = (v: string) => `"${v.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    for (const conv of conversations) {
      for (const m of conv.messages) {
        rows.push(
          [
            esc(new Date(m.timestamp).toISOString()),
            esc(conv.name),
            esc(conv.phone || conv.jid),
            esc(m.direction),
            esc(m.sender),
            esc(m.language),
            esc(m.mediaKind),
            esc(m.text),
          ].join(',')
        );
      }
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cuicat-message-history.csv"');
    res.send(rows.join('\n'));
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cuicat-message-history.json"');
  res.send(JSON.stringify({ exportedAt: new Date().toISOString(), conversations }, null, 2));
});

async function setupFrontend(): Promise<void> {
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');

  if (isProd && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }
}

async function main(): Promise<void> {
  await setupFrontend();

  server.listen(PORT, '0.0.0.0', () => {
    const entry = store.addLog(
      'success',
      'system',
      `CUICAT server started on http://localhost:${PORT}`,
      gemini.isConfigured() ? 'Gemini API key detected in server environment.' : 'GEMINI_API_KEY not configured yet.'
    );
    broadcast({ type: 'log:new', payload: entry });
    console.log(`\nCUICAT WhatsApp AI Bot running at http://localhost:${PORT}`);
    console.log(`Gemini API key configured: ${gemini.isConfigured() ? 'Yes' : 'No (set GEMINI_API_KEY in .env or Secrets)'}\n`);

    // Automatically boot real Baileys WhatsApp connection so QR appears immediately
    whatsapp.connect().catch((err) => {
      console.error('[whatsapp] Auto-start error:', err);
    });
  });

  // Periodic live diagnostics refresh when clients are open
  const diagInterval = setInterval(() => {
    if (wss.clients.size > 0) {
      broadcast({ type: 'diagnostics:update', payload: buildDiagnostics() });
    }
  }, 5000);
  diagInterval.unref();

  const gracefulShutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}. Flushing data and closing WhatsApp socket safely...`);
    clearInterval(diagInterval);
    await whatsapp.shutdown();
    store.flushNow();
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2500).unref();
  };

  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
