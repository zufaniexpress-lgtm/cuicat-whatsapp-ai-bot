import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  Bot,
  AlertCircle,
  WifiOff,
  ArrowRight,
} from 'lucide-react';
import type { BotSettings, GeminiStatus, ServerDiagnostics, WhatsAppState } from '../types.ts';
import { formatDateTime, formatRelativeTime, getStatusMeta } from '../lib/format.ts';

interface ConnectionViewProps {
  whatsapp: WhatsAppState;
  gemini: GeminiStatus;
  settings: BotSettings;
  diagnostics: ServerDiagnostics;
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onResetSession: () => Promise<void>;
  onToggleAi: (enabled: boolean) => Promise<void>;
  onTestGemini: () => Promise<void>;
  onTestSelf: () => Promise<void>;
  onNavigate: (tab: 'connection' | 'conversations' | 'history' | 'settings' | 'diagnostics') => void;
}

export function ConnectionView({
  whatsapp,
  gemini,
  settings,
  diagnostics,
  onConnect,
  onDisconnect,
  onResetSession,
  onToggleAi,
  onTestGemini,
  onTestSelf,
  onNavigate,
}: ConnectionViewProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const meta = getStatusMeta(whatsapp.status);

  const runAction = async (name: string, fn: () => Promise<void>) => {
    setBusyAction(name);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const toneTextClass =
    meta.tone === 'success'
      ? 'text-[#15803D]'
      : meta.tone === 'warning'
        ? 'text-[#B45309]'
        : meta.tone === 'error'
          ? 'text-[#B91C1C]'
          : 'text-slate-600';

  const toneDotClass =
    meta.tone === 'success'
      ? 'bg-[#16A34A]'
      : meta.tone === 'warning'
        ? 'bg-[#D97706]'
        : meta.tone === 'error'
          ? 'bg-[#DC2626]'
          : 'bg-slate-400';

  return (
    <div className="space-y-6">
      {/* Primary two-column connection workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Real WhatsApp QR & Live Session Card */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
                  WhatsApp Connection
                </h2>
                <p className="text-sm text-slate-500 mt-0.5">{meta.description}</p>
              </div>
              <div className={`flex items-center gap-2 text-sm font-medium ${toneTextClass}`}>
                <span className={`w-2 h-2 rounded-full ${toneDotClass}`} aria-hidden="true" />
                <span>{meta.label}</span>
              </div>
            </div>

            {/* Central live QR / connected display */}
            <div className="py-8 flex flex-col items-center justify-center min-h-[340px]">
              {whatsapp.status === 'connected' ? (
                <div className="w-full max-w-md text-center space-y-5">
                  <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#15803D]">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xl font-semibold text-slate-900">
                      {whatsapp.pushName || 'WhatsApp account linked'}
                    </p>
                    <p className="font-mono text-sm text-slate-600 tabular-nums">
                      {whatsapp.phoneNumber ? `+${whatsapp.phoneNumber}` : whatsapp.jid || 'Active session'}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Connected {whatsapp.connectedAt ? formatDateTime(whatsapp.connectedAt) : 'now'}
                    <span aria-hidden="true"> · </span>
                    Session saved to disk for automatic reconnection
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => runAction('self', onTestSelf)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {busyAction === 'self' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      Send test message to my phone
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('conversations')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open live inbox
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : whatsapp.status === 'qr_ready' && whatsapp.qrDataUrl ? (
                <div className="flex flex-col items-center text-center space-y-5">
                  <div className="p-4 bg-white border border-slate-200 rounded-xl">
                    <img
                      src={whatsapp.qrDataUrl}
                      alt="WhatsApp Web QR code for pairing CUICAT bot"
                      className="w-60 h-60 sm:w-64 sm:h-64 block"
                    />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <p className="text-sm font-semibold text-slate-900">
                      Scan this QR code with WhatsApp
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed tabular-nums">
                      Generated {formatRelativeTime(whatsapp.qrUpdatedAt)}
                      <span aria-hidden="true"> · </span>
                      Refreshes automatically if it expires before scanning
                    </p>
                  </div>
                </div>
              ) : whatsapp.status === 'starting' ||
                whatsapp.status === 'connecting' ||
                whatsapp.status === 'reconnecting' ? (
                <div className="text-center space-y-4 max-w-sm">
                  <div className="mx-auto w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-700">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-slate-900">
                      {whatsapp.status === 'reconnecting'
                        ? `Reconnecting to WhatsApp (attempt ${whatsapp.reconnectAttempt})`
                        : whatsapp.hasSavedSession
                          ? 'Restoring saved WhatsApp session'
                          : 'Preparing live QR code'}
                    </p>
                    <p className="text-sm text-slate-500">
                      {whatsapp.lastDisconnectReason
                        ? whatsapp.lastDisconnectReason
                        : 'Connecting directly to WhatsApp Web servers via Baileys.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-4 max-w-sm">
                  <div className="mx-auto w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                    {whatsapp.status === 'logged_out' || whatsapp.status === 'error' ? (
                      <AlertCircle className="w-6 h-6 text-[#B91C1C]" />
                    ) : (
                      <WifiOff className="w-6 h-6" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-slate-900">
                      {whatsapp.status === 'logged_out'
                        ? 'Session logged out'
                        : whatsapp.status === 'error'
                          ? 'Could not complete connection'
                          : 'WhatsApp is disconnected'}
                    </p>
                    <p className="text-sm text-slate-500 leading-relaxed">
                      {whatsapp.lastError ||
                        (whatsapp.hasSavedSession
                          ? 'Your previous session is saved on disk. Reconnect without scanning again.'
                          : 'Click Connect to generate a fresh QR code from WhatsApp Web.')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action bar */}
          <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {whatsapp.status !== 'connected' ? (
                <button
                  type="button"
                  onClick={() => runAction('connect', onConnect)}
                  disabled={busyAction !== null || whatsapp.status === 'starting'}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction === 'connect' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  {whatsapp.hasSavedSession ? 'Reconnect' : 'Generate QR code'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => runAction('disconnect', onDisconnect)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction === 'disconnect' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Power className="w-4 h-4" />
                  )}
                  Disconnect
                </button>
              )}

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-[#B91C1C] hover:bg-red-50 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset &amp; new QR
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      void runAction('reset', onResetSession);
                    }}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#B91C1C] rounded-lg hover:bg-[#991B1B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {busyAction === 'reset' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Confirm clear session
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div className="text-xs text-slate-500 tabular-nums">
              {whatsapp.hasSavedSession ? 'Saved credentials on disk' : 'No saved session yet'}
            </div>
          </div>
        </section>

        {/* Right: Quick Setup Steps & AI Readiness */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Phone linking instructions */}
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-base pb-3 border-b border-slate-100">
                <Smartphone className="w-4 h-4 text-[#0F766E]" />
                <h3>How to pair your phone</h3>
              </div>
              <ol className="mt-4 space-y-3.5 text-sm text-slate-600">
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums pt-0.5 shrink-0">
                    01.
                  </span>
                  <span>
                    Open <strong className="font-medium text-slate-900">WhatsApp</strong> on your Android or iPhone.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums pt-0.5 shrink-0">
                    02.
                  </span>
                  <span>
                    Tap <strong className="font-medium text-slate-900">Menu</strong> (or Settings on iPhone) and choose{' '}
                    <strong className="font-medium text-slate-900">Linked devices</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums pt-0.5 shrink-0">
                    03.
                  </span>
                  <span>
                    Tap <strong className="font-medium text-slate-900">Link a device</strong> and scan the QR code on the left.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums pt-0.5 shrink-0">
                    04.
                  </span>
                  <span>
                    Credentials save automatically inside <span className="font-mono text-xs text-slate-800">auth_info_baileys/</span> so normal restarts reconnect without rescanning.
                  </span>
                </li>
              </ol>
            </div>

            {/* AI Auto-reply control */}
            <div className="pt-5 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">AI Auto-Reply</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {settings.languageMode === 'auto'
                      ? 'Auto-detects Kiswahili and English'
                      : settings.languageMode === 'sw'
                        ? 'Replies in Kiswahili'
                        : 'Replies in English'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.aiEnabled}
                  onClick={() => runAction('ai', () => onToggleAi(!settings.aiEnabled))}
                  disabled={busyAction === 'ai'}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] ${
                    settings.aiEnabled ? 'bg-[#0F766E]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      settings.aiEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Gemini API status */}
            <div className="pt-5 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#0F766E]" />
                  <h3 className="text-sm font-semibold text-slate-900">Google Gemini API</h3>
                </div>
                <span
                  className={`text-xs font-medium ${
                    gemini.configured ? 'text-[#15803D]' : 'text-[#B45309]'
                  }`}
                >
                  {gemini.configured ? 'Key configured' : 'Missing key'}
                </span>
              </div>

              <div className="text-xs text-slate-500 space-y-1 tabular-nums">
                <p>
                  Model: <span className="font-mono text-slate-800">{gemini.model}</span>
                  <span aria-hidden="true"> · </span>
                  AI replies sent: <span className="font-mono text-slate-800">{gemini.totalReplies}</span>
                </p>
                {gemini.lastTestAt && (
                  <p className={gemini.lastTestOk ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    Last test: {gemini.lastTestOk ? `Passed in ${gemini.lastTestLatencyMs}ms` : gemini.lastTestError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => runAction('gemini', onTestGemini)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction === 'gemini' && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  Test Gemini connection
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Configure AI &amp; rules
                </button>
              </div>
            </div>
          </div>

          <div className="pt-5 mt-5 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-4 tabular-nums">
            <span>Baileys {diagnostics.baileysVersion}</span>
            <span>{diagnostics.authFilesCount} session files</span>
          </div>
        </section>
      </div>

      {/* Flat horizontal summary strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        <div className="p-5">
          <p className="text-xs text-slate-500">WhatsApp status</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{meta.label}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Conversations saved</p>
          <p className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {diagnostics.conversationCount}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Total messages</p>
          <p className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {diagnostics.totalMessageCount}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Language mode</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {settings.languageMode === 'auto'
              ? 'Auto (SW / EN)'
              : settings.languageMode === 'sw'
                ? 'Kiswahili'
                : 'English'}
          </p>
        </div>
      </div>
    </div>
  );
}
