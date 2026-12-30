import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  Plus,
  Search,
  Send,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { Conversation, WhatsAppConnectionStatus } from '../types.ts';
import { formatLanguage, formatRelativeTime, formatTime } from '../lib/format.ts';

interface ConversationsViewProps {
  conversations: Conversation[];
  whatsappStatus: WhatsAppConnectionStatus;
  globalAiEnabled: boolean;
  onSendMessage: (jid: string, text: string) => Promise<void>;
  onSendToPhone: (phone: string, text: string) => Promise<string | null>;
  onToggleChatAi: (jid: string, paused: boolean) => Promise<void>;
  onMarkRead: (jid: string) => Promise<void>;
  onClearChat: (jid: string) => Promise<void>;
}

export function ConversationsView({
  conversations,
  whatsappStatus,
  globalAiEnabled,
  onSendMessage,
  onSendToPhone,
  onToggleChatAi,
  onMarkRead,
  onClearChat,
}: ConversationsViewProps) {
  const [selectedJid, setSelectedJid] = useState<string | null>(
    conversations[0]?.jid ?? null
  );
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.jid === selectedJid) ?? null,
    [conversations, selectedJid]
  );

  useEffect(() => {
    if (!selectedJid && conversations.length > 0) {
      setSelectedJid(conversations[0].jid);
    } else if (selectedJid && !conversations.some((c) => c.jid === selectedJid)) {
      setSelectedJid(conversations[0]?.jid ?? null);
    }
  }, [conversations, selectedJid]);

  useEffect(() => {
    if (activeConversation && activeConversation.unreadCount > 0) {
      void onMarkRead(activeConversation.jid);
    }
    setConfirmClear(false);
  }, [activeConversation?.jid]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation || !replyText.trim() || sending) return;
    setSending(true);
    try {
      await onSendMessage(activeConversation.jid, replyText.trim());
      setReplyText('');
    } finally {
      setSending(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhone.trim() || !newMessage.trim() || sending) return;
    setSending(true);
    try {
      const createdJid = await onSendToPhone(newPhone.trim(), newMessage.trim());
      if (createdJid) {
        setSelectedJid(createdJid);
        setNewPhone('');
        setNewMessage('');
        setShowNewModal(false);
      }
    } finally {
      setSending(false);
    }
  };

  const isConnected = whatsappStatus === 'connected';

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col lg:flex-row min-h-[640px] lg:h-[calc(100vh-148px)]">
      {/* Left sidebar: conversation list */}
      <aside className="w-full lg:w-[320px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col max-h-[300px] lg:max-h-none">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Live Conversations ({conversations.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-emerald-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New chat
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contact or message"
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                {search ? 'No matching chats' : 'No conversations yet'}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                {search
                  ? 'Try a different contact name or phone number.'
                  : 'Once your phone is paired, incoming WhatsApp messages appear here in real time.'}
              </p>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.jid === selectedJid;
              return (
                <button
                  key={conv.jid}
                  type="button"
                  onClick={() => setSelectedJid(conv.jid)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-sm truncate ${
                        isSelected || conv.unreadCount > 0
                          ? 'font-semibold text-slate-900'
                          : 'font-medium text-slate-800'
                      }`}
                    >
                      {conv.name}
                    </p>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTime(conv.lastMessageAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-1">
                    {conv.lastMessageText || 'No messages'}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-400">
                    <span>
                      {formatLanguage(conv.language)}
                      <span aria-hidden="true"> · </span>
                      {conv.aiPaused ? 'AI paused' : 'AI active'}
                    </span>
                    {conv.unreadCount > 0 && (
                      <span className="font-mono font-semibold text-[#0F766E] tabular-nums">
                        {conv.unreadCount} new
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right pane: active message thread */}
      <div className="flex-1 flex flex-col min-w-0">
        {activeConversation ? (
          <>
            {/* Thread header */}
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  {activeConversation.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {activeConversation.phone
                    ? `+${activeConversation.phone}`
                    : activeConversation.isGroup
                      ? 'WhatsApp Group'
                      : activeConversation.jid}
                  <span aria-hidden="true" className="font-sans"> · </span>
                  <span className="font-sans">{formatLanguage(activeConversation.language)}</span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void onToggleChatAi(activeConversation.jid, !activeConversation.aiPaused)
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeConversation.aiPaused
                      ? 'bg-amber-50 text-[#B45309] hover:bg-amber-100'
                      : 'bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  {activeConversation.aiPaused ? 'Resume AI' : 'AI active'}
                </button>

                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="p-2 text-slate-400 hover:text-[#B91C1C] hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    title="Delete conversation history"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClear(false);
                        void onClearChat(activeConversation.jid);
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!globalAiEnabled && (
              <div className="px-5 py-2 bg-amber-50 border-b border-amber-100 text-xs text-[#92400E]">
                Global AI auto-reply is currently turned off. You can still reply manually below.
              </div>
            )}

            {/* Message list */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#F8FAFC]">
              {activeConversation.messages.map((msg) => {
                const isOutbound = msg.direction === 'outbound';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[82%] sm:max-w-[70%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        isOutbound
                          ? msg.sender === 'ai'
                            ? 'bg-[#0F766E] text-white'
                            : 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-900'
                      }`}
                    >
                      {msg.mediaKind !== 'text' && (
                        <div
                          className={`flex items-center gap-1.5 text-xs mb-1 ${
                            isOutbound ? 'text-white/80' : 'text-slate-500'
                          }`}
                        >
                          {msg.mediaKind === 'image' && <ImageIcon className="w-3.5 h-3.5" />}
                          {msg.mediaKind === 'document' && <FileText className="w-3.5 h-3.5" />}
                          {msg.mediaKind === 'audio' && <Mic className="w-3.5 h-3.5" />}
                          <span className="capitalize">
                            {msg.mediaFileName || msg.mediaKind}
                          </span>
                        </div>
                      )}
                      {msg.text}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1 px-1 text-[11px] text-slate-400 tabular-nums">
                      {msg.sender === 'ai' && (
                        <span className="inline-flex items-center gap-1">
                          <Bot className="w-3 h-3" />
                          AI
                        </span>
                      )}
                      {msg.sender === 'human' && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" />
                          Manual
                        </span>
                      )}
                      {msg.sender === 'system' && <span>Welcome</span>}
                      {msg.sender === 'contact' && <span>{formatLanguage(msg.language)}</span>}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatTime(msg.timestamp)}</span>
                    </div>
                  </div>
                );
              })}
              <div ref={endOfMessagesRef} />
            </div>

            {/* Reply composer */}
            <form
              onSubmit={handleSendReply}
              className="p-4 border-t border-slate-200 bg-white flex items-center gap-3"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                disabled={!isConnected || sending}
                placeholder={
                  isConnected
                    ? `Write a manual reply to ${activeConversation.name}...`
                    : 'Connect WhatsApp first to send manual replies'
                }
                className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!isConnected || !replyText.trim() || sending}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Send
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3 bg-[#F8FAFC]">
            <MessageSquare className="w-10 h-10 text-slate-300" />
            <h3 className="text-base font-semibold text-slate-800">No conversation selected</h3>
            <p className="text-sm text-slate-500 max-w-sm leading-relaxed">
              When someone sends a WhatsApp message to your linked number, the conversation and AI
              replies will stream here automatically.
            </p>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              disabled={!isConnected}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Start a message
            </button>
          </div>
        )}
      </div>

      {/* Start new chat modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Send a WhatsApp message</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleStartNewChat} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Phone number (with country code, no +)
                </label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="255712345678"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Message</label>
                <textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  rows={3}
                  required
                  placeholder="Habari! Hello from CUICAT."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                />
              </div>
              {!isConnected && (
                <p className="text-xs text-[#B45309]">
                  Connect WhatsApp via QR code before sending messages.
                </p>
              )}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isConnected || sending}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
                >
                  {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send message
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
