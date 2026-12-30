import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  History,
  Loader2,
  Menu,
  MessageSquare,
  QrCode,
  Settings,
  X,
} from 'lucide-react';
import type {
  BotSettings,
  ChatMessage,
  Conversation,
  DashboardSnapshot,
  LogEntry,
  WsEvent,
} from './types.ts';
import { getStatusMeta } from './lib/format.ts';
import { ConnectionView } from './components/ConnectionView.tsx';
import { ConversationsView } from './components/ConversationsView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { DiagnosticsView } from './components/DiagnosticsView.tsx';

type NavTab = 'connection' | 'conversations' | 'history' | 'settings' | 'diagnostics';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof QrCode }> = [
  { id: 'connection', label: 'Connection', icon: QrCode },
  { id: 'conversations', label: 'Conversations', icon: MessageSquare },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Bot Settings', icon: Settings },
  { id: 'diagnostics', label: 'Logs & System', icon: Activity },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('connection');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    toastCounter.current += 1;
    const id = toastCounter.current;
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3800);
  }, []);

  const applyWsEvent = useCallback((event: WsEvent) => {
    setSnapshot((prev) => {
      if (event.type === 'state:sync') {
        return event.payload;
      }
      if (!prev) return prev;

      switch (event.type) {
        case 'whatsapp:status':
          return { ...prev, whatsapp: event.payload };
        case 'gemini:status':
          return { ...prev, gemini: event.payload };
        case 'settings:updated':
          return { ...prev, settings: event.payload };
        case 'diagnostics:update':
          return { ...prev, diagnostics: event.payload };
        case 'logs:cleared':
          return { ...prev, logs: [] };
        case 'log:new': {
          const exists = prev.logs.some((l) => l.id === event.payload.id);
          if (exists) return prev;
          const nextLogs: LogEntry[] = [...prev.logs, event.payload].slice(-400);
          return { ...prev, logs: nextLogs };
        }
        case 'conversation:cleared':
          return {
            ...prev,
            conversations: prev.conversations.filter((c) => c.jid !== event.payload.jid),
          };
        case 'conversation:upsert': {
          const idx = prev.conversations.findIndex((c) => c.jid === event.payload.jid);
          let next: Conversation[];
          if (idx === -1) {
            next = [{ ...event.payload, messages: [] }, ...prev.conversations];
          } else {
            next = [...prev.conversations];
            next[idx] = { ...next[idx], ...event.payload };
          }
          next.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
          return { ...prev, conversations: next };
        }
        case 'message:new': {
          const msg: ChatMessage = event.payload;
          const idx = prev.conversations.findIndex((c) => c.jid === msg.jid);
          if (idx === -1) return prev;
          const conv = prev.conversations[idx];
          if (conv.messages.some((m) => m.id === msg.id)) return prev;
          const nextConv: Conversation = {
            ...conv,
            messages: [...conv.messages, msg].slice(-200),
          };
          const nextList = [...prev.conversations];
          nextList[idx] = nextConv;
          return { ...prev, conversations: nextList };
        }
        default:
          return prev;
      }
    });
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`Server responded with ${res.status}`);
      const data = (await res.json()) as DashboardSnapshot;
      setSnapshot(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach CUICAT backend server.');
    }
  }, []);

  useEffect(() => {
    void fetchInitialState();

    let disposed = false;

    const connectWs = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
      };

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as WsEvent;
          if (parsed && typeof parsed === 'object' && 'type' in parsed) {
            applyWsEvent(parsed);
          }
        } catch {
          // Ignore non-event frames (e.g. pong)
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(connectWs, 2500);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [applyWsEvent, fetchInitialState]);

  const apiCall = useCallback(
    async <T,>(url: string, options?: RequestInit): Promise<T | null> => {
      try {
        const res = await fetch(url, {
          headers: { 'Content-Type': 'application/json' },
          ...options,
        });
        const data = (await res.json()) as T & { ok?: boolean; error?: string };
        if (!res.ok) {
          showToast(data?.error || `Request failed (${res.status})`, 'error');
          return null;
        }
        return data;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Network error.', 'error');
        return null;
      }
    },
    [showToast]
  );

  const handleConnect = () =>
    apiCall('/api/whatsapp/connect', { method: 'POST' }).then(() => {});

  const handleDisconnect = () =>
    apiCall('/api/whatsapp/disconnect', { method: 'POST' }).then((res) => {
      if (res) showToast('WhatsApp disconnected. Saved session preserved.', 'info');
    });

  const handleResetSession = () =>
    apiCall('/api/whatsapp/reset', { method: 'POST' }).then((res) => {
      if (res) showToast('Session cleared. Generating a fresh QR code.', 'info');
    });

  const handleTestSelf = () =>
    apiCall<{ sentTo: string }>('/api/whatsapp/test-self', { method: 'POST' }).then((res) => {
      if (res) showToast(`Test message sent to ${res.sentTo}.`, 'success');
    });

  const handleSaveSettings = async (patch: Partial<BotSettings>): Promise<boolean> => {
    const res = await apiCall('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res) {
      showToast('Settings saved.', 'success');
      return true;
    }
    return false;
  };

  const handleToggleAi = async (enabled: boolean) => {
    const ok = await handleSaveSettings({ aiEnabled: enabled });
    if (ok) {
      showToast(enabled ? 'AI auto-reply enabled.' : 'AI auto-reply paused.', 'info');
    }
  };

  const handleTestGemini = async () => {
    const res = await apiCall<{ ok: boolean; latencyMs: number; replyPreview?: string }>(
      '/api/gemini/test',
      { method: 'POST' }
    );
    if (res?.ok) {
      showToast(`Gemini responded in ${res.latencyMs}ms.`, 'success');
    }
  };

  const handleSendMessage = async (jid: string, text: string) => {
    await apiCall('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify({ jid, text }),
    });
  };

  const handleSendToPhone = async (phone: string, text: string): Promise<string | null> => {
    const res = await apiCall<{ conversation?: { jid: string } }>('/api/messages/send-phone', {
      method: 'POST',
      body: JSON.stringify({ phone, text }),
    });
    return res?.conversation?.jid ?? null;
  };

  const handleToggleChatAi = async (jid: string, paused: boolean) => {
    await apiCall(`/api/conversations/${encodeURIComponent(jid)}/ai`, {
      method: 'PATCH',
      body: JSON.stringify({ aiPaused: paused }),
    });
  };

  const handleMarkRead = async (jid: string) => {
    await apiCall(`/api/conversations/${encodeURIComponent(jid)}/read`, {
      method: 'POST',
    });
  };

  const handleClearChat = async (jid: string) => {
    const res = await apiCall(`/api/conversations/${encodeURIComponent(jid)}`, {
      method: 'DELETE',
    });
    if (res) showToast('Conversation deleted.', 'info');
  };

  const handleRefreshDiagnostics = async () => {
    const res = await apiCall<DashboardSnapshot['diagnostics']>('/api/diagnostics');
    if (res) {
      setSnapshot((prev) => (prev ? { ...prev, diagnostics: res } : prev));
    }
  };

  const handleClearLogs = async () => {
    await apiCall('/api/logs', { method: 'DELETE' });
    showToast('Logs cleared.', 'info');
  };

  const totalUnread = snapshot
    ? snapshot.conversations.reduce((sum, c) => sum + c.unreadCount, 0)
    : 0;

  const currentTabTitle = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Connection';
  const statusMeta = snapshot ? getStatusMeta(snapshot.whatsapp.status) : null;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[248px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              width="26"
              height="26"
              viewBox="0 0 28 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="8" fill="#0F766E" />
              <path
                d="M14 6.75C9.99594 6.75 6.75 9.81143 6.75 13.5882C6.75 14.9565 7.17635 16.2308 7.91103 17.3005L6.92 21.08L10.8794 20.0684C11.8427 20.5458 12.8992 20.812 14 20.812C18.0041 20.812 21.25 17.7506 21.25 13.9738C21.25 10.197 18.0041 6.75 14 6.75Z"
                stroke="white"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <circle cx="11.2" cy="13.8" r="1.1" fill="white" />
              <circle cx="14" cy="13.8" r="1.1" fill="white" />
              <circle cx="16.8" cy="13.8" r="1.1" fill="white" />
            </svg>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              CUICAT
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-[#0F766E]' : 'text-slate-400'}`}
                  />
                  {item.label}
                </span>
                {item.id === 'conversations' && totalUnread > 0 && (
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                    {totalUnread}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-slate-100 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Local-first runtime</p>
          <p className="tabular-nums">
            Live sync: {wsConnected ? 'Connected' : 'Reconnecting'}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean single-line top bar */}
        <header className="h-16 sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {currentTabTitle}
            </h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {statusMeta && (
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    statusMeta.tone === 'success'
                      ? 'bg-[#16A34A]'
                      : statusMeta.tone === 'warning'
                        ? 'bg-[#D97706]'
                        : statusMeta.tone === 'error'
                          ? 'bg-[#DC2626]'
                          : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{statusMeta.label}</span>
              </div>
            )}

            {snapshot && (
              <button
                type="button"
                onClick={() => void handleToggleAi(!snapshot.settings.aiEnabled)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  snapshot.settings.aiEnabled
                    ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                    : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                }`}
              >
                {snapshot.settings.aiEnabled ? 'AI ON' : 'AI OFF'}
              </button>
            )}
          </div>
        </header>

        {/* Active Route Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {loadError ? (
            <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto my-12">
              <p className="text-base font-semibold text-slate-900">Could not reach backend server</p>
              <p className="text-sm text-slate-500">{loadError}</p>
              <button
                type="button"
                onClick={() => void fetchInitialState()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
              >
                Retry connection
              </button>
            </div>
          ) : !snapshot ? (
            <div className="flex items-center justify-center min-h-[420px] gap-3 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
              <span>Loading CUICAT dashboard...</span>
            </div>
          ) : activeTab === 'connection' ? (
            <ConnectionView
              whatsapp={snapshot.whatsapp}
              gemini={snapshot.gemini}
              settings={snapshot.settings}
              diagnostics={snapshot.diagnostics}
              onConnect={handleConnect}
              onDisconnect={handleDisconnect}
              onResetSession={handleResetSession}
              onToggleAi={handleToggleAi}
              onTestGemini={handleTestGemini}
              onTestSelf={handleTestSelf}
              onNavigate={setActiveTab}
            />
          ) : activeTab === 'conversations' ? (
            <ConversationsView
              conversations={snapshot.conversations}
              whatsappStatus={snapshot.whatsapp.status}
              globalAiEnabled={snapshot.settings.aiEnabled}
              onSendMessage={handleSendMessage}
              onSendToPhone={handleSendToPhone}
              onToggleChatAi={handleToggleChatAi}
              onMarkRead={handleMarkRead}
              onClearChat={handleClearChat}
            />
          ) : activeTab === 'history' ? (
            <HistoryView conversations={snapshot.conversations} />
          ) : activeTab === 'settings' ? (
            <SettingsView
              settings={snapshot.settings}
              gemini={snapshot.gemini}
              onSaveSettings={handleSaveSettings}
              onTestGemini={handleTestGemini}
            />
          ) : (
            <DiagnosticsView
              logs={snapshot.logs}
              diagnostics={snapshot.diagnostics}
              wsConnected={wsConnected}
              onRefreshDiagnostics={handleRefreshDiagnostics}
              onClearLogs={handleClearLogs}
            />
          )}
        </main>
      </div>

      {/* Transient feedback toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg text-sm font-medium border shadow-sm transition-opacity ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#14532D]'
              : toast.tone === 'error'
                ? 'bg-red-50 border-red-200 text-[#7F1D1D]'
                : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
