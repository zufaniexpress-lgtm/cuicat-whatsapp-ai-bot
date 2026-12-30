export type WhatsAppConnectionStatus =
  | 'idle'
  | 'starting'
  | 'qr_ready'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'logged_out'
  | 'error';

export type DetectedLanguage = 'en' | 'sw' | 'mixed' | 'unknown';

export type LanguageMode = 'auto' | 'en' | 'sw';

export type RestrictionMode = 'all' | 'allowlist' | 'blocklist';

export type GeminiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type MessageDirection = 'inbound' | 'outbound';

export type MessageSender = 'contact' | 'ai' | 'human' | 'system';

export type MediaKind = 'text' | 'image' | 'document' | 'audio' | 'video' | 'sticker' | 'other';

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export type LogCategory = 'whatsapp' | 'gemini' | 'system' | 'ws';

export interface BotSettings {
  botName: string;
  aiEnabled: boolean;
  geminiModel: GeminiModelId;
  thinkingLevel: ThinkingLevel;
  languageMode: LanguageMode;
  personality: string;
  welcomeEnabled: boolean;
  welcomeMessage: string;
  restrictionMode: RestrictionMode;
  allowedNumbers: string[];
  blockedNumbers: string[];
  ignoreGroups: boolean;
  maxContextMessages: number;
  replyDelayMs: number;
  autoReplyMedia: boolean;
}

export interface ChatMessage {
  id: string;
  jid: string;
  waMessageId?: string;
  direction: MessageDirection;
  sender: MessageSender;
  text: string;
  mediaKind: MediaKind;
  mediaMimeType?: string;
  mediaFileName?: string;
  language: DetectedLanguage;
  timestamp: number;
  status: 'received' | 'sent' | 'failed';
  error?: string;
}

export interface Conversation {
  jid: string;
  phone: string;
  name: string;
  isGroup: boolean;
  aiPaused: boolean;
  language: DetectedLanguage;
  unreadCount: number;
  lastMessageText: string;
  lastMessageAt: number;
  messageCount: number;
  messages: ChatMessage[];
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  category: LogCategory;
  message: string;
  detail?: string;
}

export interface WhatsAppState {
  status: WhatsAppConnectionStatus;
  qrDataUrl: string | null;
  qrUpdatedAt: number | null;
  phoneNumber: string | null;
  pushName: string | null;
  jid: string | null;
  connectedAt: number | null;
  lastDisconnectReason: string | null;
  reconnectAttempt: number;
  hasSavedSession: boolean;
  lastError: string | null;
}

export interface GeminiStatus {
  configured: boolean;
  model: GeminiModelId;
  lastTestAt: number | null;
  lastTestOk: boolean | null;
  lastTestLatencyMs: number | null;
  lastTestError: string | null;
  lastReplyAt: number | null;
  totalReplies: number;
}

export interface ServerDiagnostics {
  nodeVersion: string;
  platform: string;
  arch: string;
  pid: number;
  uptimeSeconds: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  memoryHeapTotalMb: number;
  port: number;
  wsClients: number;
  authDirExists: boolean;
  authFilesCount: number;
  dataDirPath: string;
  authDirPath: string;
  conversationCount: number;
  totalMessageCount: number;
  logCount: number;
  geminiConfigured: boolean;
  baileysVersion: string;
}

export interface DashboardSnapshot {
  whatsapp: WhatsAppState;
  gemini: GeminiStatus;
  settings: BotSettings;
  conversations: Conversation[];
  logs: LogEntry[];
  diagnostics: ServerDiagnostics;
}

export type WsEvent =
  | { type: 'state:sync'; payload: DashboardSnapshot }
  | { type: 'whatsapp:status'; payload: WhatsAppState }
  | { type: 'gemini:status'; payload: GeminiStatus }
  | { type: 'settings:updated'; payload: BotSettings }
  | { type: 'conversation:upsert'; payload: Omit<Conversation, 'messages'> }
  | { type: 'message:new'; payload: ChatMessage }
  | { type: 'conversation:cleared'; payload: { jid: string } }
  | { type: 'log:new'; payload: LogEntry }
  | { type: 'logs:cleared' }
  | { type: 'diagnostics:update'; payload: ServerDiagnostics };
