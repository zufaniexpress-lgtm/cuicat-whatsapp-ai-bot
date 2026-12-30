import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { ChatMessage, Conversation } from '../types.ts';
import { formatDateTime, formatLanguage } from '../lib/format.ts';

interface HistoryViewProps {
  conversations: Conversation[];
}

interface FlatRow extends ChatMessage {
  contactName: string;
  phone: string;
}

export function HistoryView({ conversations }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'inbound' | 'outbound'>('all');
  const [senderFilter, setSenderFilter] = useState<'all' | 'contact' | 'ai' | 'human' | 'system'>('all');
  const [languageFilter, setLanguageFilter] = useState<'all' | 'en' | 'sw' | 'mixed'>('all');

  const allRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        rows.push({
          ...msg,
          contactName: conv.name,
          phone: conv.phone || conv.jid,
        });
      }
    }
    rows.sort((a, b) => b.timestamp - a.timestamp);
    return rows;
  }, [conversations]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (directionFilter !== 'all' && row.direction !== directionFilter) return false;
      if (senderFilter !== 'all' && row.sender !== senderFilter) return false;
      if (languageFilter !== 'all' && row.language !== languageFilter) return false;
      if (!q) return true;
      return (
        row.contactName.toLowerCase().includes(q) ||
        row.phone.toLowerCase().includes(q) ||
        row.text.toLowerCase().includes(q)
      );
    });
  }, [allRows, search, directionFilter, senderFilter, languageFilter]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Header & filter bar */}
      <div className="p-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Message History</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Showing {filteredRows.length} of {allRows.length} persisted messages stored locally on disk
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/export/history?format=csv"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
            <a
              href="/api/export/history?format=json"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search message text, contact, or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>

          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as typeof directionFilter)}
            aria-label="Filter by direction"
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">All directions</option>
            <option value="inbound">Inbound</option>
            <option value="outbound">Outbound</option>
          </select>

          <select
            value={senderFilter}
            onChange={(e) => setSenderFilter(e.target.value as typeof senderFilter)}
            aria-label="Filter by sender"
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">All senders</option>
            <option value="contact">Contact</option>
            <option value="ai">Gemini AI</option>
            <option value="human">Manual reply</option>
            <option value="system">Welcome message</option>
          </select>

          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value as typeof languageFilter)}
            aria-label="Filter by language"
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">All languages</option>
            <option value="en">English</option>
            <option value="sw">Kiswahili</option>
            <option value="mixed">Swahili / English</option>
          </select>
        </div>
      </div>

      {/* High-density table */}
      <div className="overflow-x-auto">
        {filteredRows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {allRows.length === 0 ? 'No message history recorded yet' : 'No messages match these filters'}
            </p>
            <p className="text-xs text-slate-500">
              {allRows.length === 0
                ? 'Messages received and sent after connecting WhatsApp are stored automatically in data/conversations.json.'
                : 'Clear or adjust the search and filter controls to view more messages.'}
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 whitespace-nowrap">Timestamp</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Contact</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Source</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Language</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Type</th>
                <th className="py-2.5 px-4">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                    {formatDateTime(row.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="font-medium text-slate-900">{row.contactName}</div>
                  </td>
                  <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                    <span
                      className={
                        row.sender === 'ai'
                          ? 'text-[#0F766E] font-medium'
                          : row.sender === 'human'
                            ? 'text-slate-900 font-medium'
                            : row.sender === 'system'
                              ? 'text-[#B45309] font-medium'
                              : 'text-slate-600'
                      }
                    >
                      {row.sender === 'ai'
                        ? 'Gemini AI'
                        : row.sender === 'human'
                          ? 'Manual'
                          : row.sender === 'system'
                            ? 'Welcome'
                            : 'Inbound'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                    {formatLanguage(row.language)}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 capitalize whitespace-nowrap">
                    {row.mediaKind}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 max-w-md truncate" title={row.text}>
                    {row.text}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
