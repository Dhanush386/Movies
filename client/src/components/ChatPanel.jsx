import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { ROOM_CONSTRAINTS, ROLES } from '@shared/events';
import { formatChatTime } from '../utils/formatters';

export function ChatPanel({ messages, currentParticipantId, onSendMessage }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setError('');
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setText('');
    } catch (err) {
      setError(err.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full min-h-[320px] flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-4">
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-cinema-elevated text-zinc-500">
              <MessageSquare className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-zinc-300">No messages yet</p>
            <p className="mt-1 text-xs text-zinc-500">
              Say hello while the movie loads!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.senderId === currentParticipantId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span className="font-semibold text-zinc-300">
                    {isSelf ? 'You' : msg.senderName}
                  </span>
                  {msg.senderRole === ROLES.HOST && (
                    <span className="rounded bg-violet-500/20 px-1.5 py-0.2 text-[10px] font-medium text-violet-300">
                      Host
                    </span>
                  )}
                  <span>{formatChatTime(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isSelf
                      ? 'rounded-tr-sm bg-gradient-to-br from-violet-600 to-purple-600 text-white'
                      : 'rounded-tl-sm border border-cinema-border bg-cinema-elevated text-zinc-100'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="mx-3 mb-2 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs text-red-300">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="border-t border-cinema-border/70 bg-cinema-surface/90 p-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={text}
            maxLength={ROOM_CONSTRAINTS.MAX_CHAT_LENGTH}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message watch party..."
            aria-label="Chat message"
            className="flex-1 rounded-xl border border-cinema-border bg-cinema-bg px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
