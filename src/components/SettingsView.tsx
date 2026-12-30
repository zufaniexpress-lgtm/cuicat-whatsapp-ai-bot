import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Save, Bot, AlertCircle } from 'lucide-react';
import type {
  BotSettings,
  GeminiModelId,
  GeminiStatus,
  LanguageMode,
  RestrictionMode,
  ThinkingLevel,
} from '../types.ts';

interface SettingsViewProps {
  settings: BotSettings;
  gemini: GeminiStatus;
  onSaveSettings: (patch: Partial<BotSettings>) => Promise<boolean>;
  onTestGemini: () => Promise<void>;
}

export function SettingsView({
  settings,
  gemini,
  onSaveSettings,
  onTestGemini,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<BotSettings>(settings);
  const [allowedText, setAllowedText] = useState(settings.allowedNumbers.join('\n'));
  const [blockedText, setBlockedText] = useState(settings.blockedNumbers.join('\n'));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setAllowedText(settings.allowedNumbers.join('\n'));
    setBlockedText(settings.blockedNumbers.join('\n'));
  }, [settings]);

  const parseLines = (raw: string): string[] =>
    raw
      .split(/[\n,]+/)
      .map((s) => s.replace(/[^\d]/g, '').trim())
      .filter((s) => s.length >= 6);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const ok = await onSaveSettings({
        ...draft,
        allowedNumbers: parseLines(allowedText),
        blockedNumbers: parseLines(blockedText),
      });
      if (ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await onTestGemini();
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {/* Gemini AI section */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#0F766E]" />
              <h2 className="text-base font-semibold text-slate-900">Google Gemini AI Configuration</h2>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Runs server-side using the environment variable <span className="font-mono text-xs text-slate-800">GEMINI_API_KEY</span> so keys never touch the browser.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium shrink-0">
            {gemini.configured ? (
              <span className="inline-flex items-center gap-1.5 text-[#15803D]">
                <CheckCircle2 className="w-4 h-4" />
                Configured on server
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#B45309]">
                <AlertCircle className="w-4 h-4" />
                GEMINI_API_KEY missing
              </span>
            )}
          </div>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed space-y-1.5">
          <p className="font-medium text-slate-900">Where to set your Gemini API key:</p>
          <p>
            In <strong className="font-medium text-slate-800">hosted preview</strong>: open <strong className="font-medium text-slate-800">Settings &gt; Secrets</strong> and add or verify <span className="font-mono text-slate-900">GEMINI_API_KEY</span>.
          </p>
          <p>
            On <strong className="font-medium text-slate-800">Windows 11 local</strong>: run <span className="font-mono text-slate-900">START.bat</span> (it creates <span className="font-mono text-slate-900">.env</span> and prompts you safely) or edit <span className="font-mono text-slate-900">.env</span> directly.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Gemini model</label>
            <select
              value={draft.geminiModel}
              onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value as GeminiModelId })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            >
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (recommended · fastest)</option>
              <option value="gemini-helium">gemini-helium (deeper reasoning)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Reasoning level</label>
            <select
              value={draft.thinkingLevel}
              onChange={(e) => setDraft({ ...draft, thinkingLevel: e.target.value as ThinkingLevel })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            >
              <option value="minimal">Minimal (lowest latency)</option>
              <option value="low">Low (fast WhatsApp replies)</option>
              <option value="medium">Medium (balanced)</option>
              <option value="high">High (deeper answers)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Reply language mode</label>
            <select
              value={draft.languageMode}
              onChange={(e) => setDraft({ ...draft, languageMode: e.target.value as LanguageMode })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            >
              <option value="auto">Auto-detect Kiswahili / English</option>
              <option value="sw">Always reply in Kiswahili</option>
              <option value="en">Always reply in English</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={testing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Test Gemini connection
          </button>
          {gemini.lastTestAt && (
            <p className={`text-xs tabular-nums ${gemini.lastTestOk ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
              {gemini.lastTestOk
                ? `Last check passed in ${gemini.lastTestLatencyMs}ms`
                : gemini.lastTestError}
            </p>
          )}
        </div>
      </section>

      {/* Bot Personality & Behavior */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Bot Personality &amp; Replies</h2>
          <p className="text-sm text-slate-500 mt-1">
            Control tone, Kiswahili/English behavior, conversation memory, and media handling.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Bot name</label>
            <input
              type="text"
              value={draft.botName}
              onChange={(e) => setDraft({ ...draft, botName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Context memory (messages)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              value={draft.maxContextMessages}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxContextMessages: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Typing delay (ms)
            </label>
            <input
              type="number"
              min={0}
              max={5000}
              step={100}
              value={draft.replyDelayMs}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  replyDelayMs: Math.max(0, Math.min(5000, Number(e.target.value) || 0)),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Personality / system instructions
          </label>
          <textarea
            rows={5}
            value={draft.personality}
            onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
          />
        </div>

        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.autoReplyMedia}
            onChange={(e) => setDraft({ ...draft, autoReplyMedia: e.target.checked })}
            className="w-4 h-4 accent-[#0F766E] rounded"
          />
          <span className="text-sm text-slate-700">
            Analyze and reply to images, PDFs, text files, and voice notes (up to 12 MB)
          </span>
        </label>
      </section>

      {/* Welcome Message */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Welcome Message</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Sent once to each new direct contact the first time they message you.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.welcomeEnabled}
            onClick={() => setDraft({ ...draft, welcomeEnabled: !draft.welcomeEnabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              draft.welcomeEnabled ? 'bg-[#0F766E]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                draft.welcomeEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <textarea
          rows={3}
          value={draft.welcomeMessage}
          onChange={(e) => setDraft({ ...draft, welcomeMessage: e.target.value })}
          disabled={!draft.welcomeEnabled}
          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] disabled:bg-slate-50 disabled:text-slate-400"
        />
      </section>

      {/* Contact Restrictions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Contact Restrictions</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Decide who receives automated replies and welcome messages.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'Reply to everyone' },
              { id: 'allowlist', label: 'Only allowed numbers' },
              { id: 'blocklist', label: 'Block specific numbers' },
            ] as Array<{ id: RestrictionMode; label: string }>
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setDraft({ ...draft, restrictionMode: option.id })}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                draft.restrictionMode === option.id
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {draft.restrictionMode === 'allowlist' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Allowed phone numbers (one per line, include country code e.g. 255712345678)
            </label>
            <textarea
              rows={4}
              value={allowedText}
              onChange={(e) => setAllowedText(e.target.value)}
              placeholder={'255712345678\n254712345678'}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
        )}

        {draft.restrictionMode === 'blocklist' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Blocked phone numbers (one per line, include country code)
            </label>
            <textarea
              rows={4}
              value={blockedText}
              onChange={(e) => setBlockedText(e.target.value)}
              placeholder={'255700000000'}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
        )}

        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.ignoreGroups}
            onChange={(e) => setDraft({ ...draft, ignoreGroups: e.target.checked })}
            className="w-4 h-4 accent-[#0F766E] rounded"
          />
          <span className="text-sm text-slate-700">
            Ignore WhatsApp group chats (recommended for personal numbers)
          </span>
        </label>
      </section>

      {/* Sticky-free Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-[#15803D] font-medium">
          {savedNotice ? 'Settings saved to data/settings.json.' : ''}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save settings
        </button>
      </div>
    </form>
  );
}
