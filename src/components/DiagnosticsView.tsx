import { useMemo, useState } from 'react';
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import type { LogCategory, LogEntry, LogLevel, ServerDiagnostics } from '../types.ts';
import { formatTimeWithSeconds, formatUptime } from '../lib/format.ts';

interface DiagnosticsViewProps {
  logs: LogEntry[];
  diagnostics: ServerDiagnostics;
  wsConnected: boolean;
  onRefreshDiagnostics: () => Promise<void>;
  onClearLogs: () => Promise<void>;
}

export function DiagnosticsView({
  logs,
  diagnostics,
  wsConnected,
  onRefreshDiagnostics,
  onClearLogs,
}: DiagnosticsViewProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LogCategory>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filteredLogs = useMemo(() => {
    return [...logs]
      .reverse()
      .filter((entry) => {
        if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
        if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
        return true;
      });
  }, [logs, levelFilter, categoryFilter]);

  const handleDownloadLogs = () => {
    const content = logs
      .map(
        (l) =>
          `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}] [${l.category}] ${l.message}${l.detail ? ` | ${l.detail}` : ''}`
      )
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cuicat-system-logs.log';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshDiagnostics();
    } finally {
      setRefreshing(false);
    }
  };

  const levelColor = (level: LogLevel) => {
    switch (level) {
      case 'success':
        return 'text-[#15803D]';
      case 'warn':
        return 'text-[#B45309]';
      case 'error':
        return 'text-[#B91C1C]';
      default:
        return 'text-slate-600';
    }
  };

  return (
    <div className="space-y-6">
      {/* Server Diagnostics */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Server Diagnostics</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live metrics read directly from the Node.js runtime and local persistence directories.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 text-sm">
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Node.js runtime</span>
            <span className="font-mono text-slate-900 tabular-nums">{diagnostics.nodeVersion}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Platform / Arch</span>
            <span className="font-mono text-slate-900">
              {diagnostics.platform} / {diagnostics.arch}
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Server uptime</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {formatUptime(diagnostics.uptimeSeconds)}
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Memory (RSS / Heap)</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {diagnostics.memoryRssMb} MB / {diagnostics.memoryHeapUsedMb} MB
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">WebSocket stream</span>
            <span className={`font-medium ${wsConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
              {wsConnected ? `Connected (${diagnostics.wsClients})` : 'Reconnecting'}
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Baileys protocol</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {diagnostics.baileysVersion}
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Local session files</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {diagnostics.authFilesCount} files
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Gemini API env</span>
            <span
              className={`font-medium ${
                diagnostics.geminiConfigured ? 'text-[#15803D]' : 'text-[#B45309]'
              }`}
            >
              {diagnostics.geminiConfigured ? 'Ready' : 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">HTTP Port / PID</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {diagnostics.port} / {diagnostics.pid}
            </span>
          </div>
        </div>
      </section>

      {/* Honest Free Hosting Comparison */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">Free Hosting Reality Check</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            WhatsApp Web (Baileys) requires a persistent background socket and writable disk for session credentials.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2 pr-4">Option</th>
                <th className="py-2 px-4">Cost</th>
                <th className="py-2 px-4">Keeps session?</th>
                <th className="py-2 pl-4">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-600">
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900">Your Windows 11 PC (START.bat)</td>
                <td className="py-3 px-4 font-mono">$0</td>
                <td className="py-3 px-4 text-[#15803D] font-medium">Yes, permanent disk</td>
                <td className="py-3 pl-4">Best zero-cost setup. Active whenever your PC is on.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900">Spare laptop / Raspberry Pi</td>
                <td className="py-3 px-4 font-mono">$0 hosting</td>
                <td className="py-3 px-4 text-[#15803D] font-medium">Yes, permanent disk</td>
                <td className="py-3 pl-4">True 24/7 uptime at home with low electricity use.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900">Oracle Cloud Always Free VM</td>
                <td className="py-3 px-4 font-mono">$0 (card check)</td>
                <td className="py-3 px-4 text-[#15803D] font-medium">Yes, persistent VM</td>
                <td className="py-3 pl-4">Real 24/7 cloud option, though signup requires a card and manual Linux setup.</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900">Ephemeral free PaaS (Render free, etc.)</td>
                <td className="py-3 px-4 font-mono">$0</td>
                <td className="py-3 px-4 text-[#B91C1C] font-medium">No, sleeps &amp; wipes</td>
                <td className="py-3 pl-4">Cannot hold a permanent WhatsApp socket without losing QR pairing on sleep/restart.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Live System Logs */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">System Logs</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {filteredLogs.length} entries shown · streamed live over WebSocket
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as typeof levelFilter)}
              aria-label="Filter log level"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All levels</option>
              <option value="info">Info</option>
              <option value="success">Success</option>
              <option value="warn">Warnings</option>
              <option value="error">Errors</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
              aria-label="Filter log category"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All modules</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="gemini">Gemini</option>
              <option value="system">System</option>
              <option value="ws">WebSocket</option>
            </select>
            <button
              type="button"
              onClick={handleDownloadLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={() => void onClearLogs()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-[#B91C1C] hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 font-mono text-xs">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-sans text-sm">
              No logs match the current filter.
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div key={entry.id} className="px-5 py-2.5 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                <span className="text-slate-400 tabular-nums shrink-0">
                  {formatTimeWithSeconds(entry.timestamp)}
                </span>
                <span className={`uppercase font-semibold w-16 shrink-0 ${levelColor(entry.level)}`}>
                  {entry.level}
                </span>
                <span className="text-slate-500 w-20 shrink-0">{entry.category}</span>
                <div className="text-slate-800 break-words min-w-0 flex-1">
                  <span>{entry.message}</span>
                  {entry.detail && (
                    <span className="text-slate-500 ml-2">— {entry.detail}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
