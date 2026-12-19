import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, Lock, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { ROOM_CONSTRAINTS, ROLES } from '@shared/events';
import { formatChatTime } from '../utils/formatters';

export function ChatPanel({
  messages,
  currentParticipantId,
  chatSeenByPeer = {},
  onSendMessage,
  e2eeReady = false,
  keyFingerprint = '',
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const lastSelfMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].senderId === currentParticipantId) {
        return messages[i];
      }
    }
    return null;
  }, [currentParticipantId, messages]);

  const seenNames = useMemo(() => {
    if (!lastSelfMessage) return [];
    return Object.entries(chatSeenByPeer)
      .filter(
        ([peerId, info]) =>
          peerId !== currentParticipantId &&
          info?.lastSeenTimestamp >= lastSelfMessage.timestamp
      )
      .map(([, info]) => info.seenByName || 'Friend');
  }, [chatSeenByPeer, currentParticipantId, lastSelfMessage]);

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
      {/* End-to-End Encryption Status Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-cinema-border/60 bg-cinema-bg/70 px-3 py-1.5 text-[10px]">
        <span
          className={`inline-flex items-center gap-1.5 font-medium ${
            e2eeReady ? 'text-emerald-400' : 'text-amber-300'
          }`}
        >
          {e2eeReady ? (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Lock className="h-3 w-3 shrink-0" />
          )}
          {e2eeReady ? 'End-to-end encrypted' : 'Securing chat key...'}
        </span>
        {e2eeReady && keyFingerprint && (
          <span
            title="Compare this safety code with your friend to verify zero-knowledge encryption"
            className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400"
          >
            {keyFingerprint}
          </span>
        )}
      </div>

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
            const isLastSelf = lastSelfMessage?.id === msg.id;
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
                    <span className="rounded bg-[#1f2de6]/25 px-1.5 py-0.2 text-[10px] font-medium text-blue-300">
                      Host
                    </span>
                  )}
                  <span>{formatChatTime(msg.timestamp)}</span>
                  {msg.encrypted && (
                    <Lock
                      className="h-2.5 w-2.5 text-emerald-400/80"
                      aria-label="Encrypted message"
                    />
                  )}
                </div>
                <div
                  className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isSelf
                      ? 'rounded-tr-sm bg-[#1f2de6] text-white'
                      : 'rounded-tl-sm border border-cinema-border bg-cinema-elevated text-zinc-100'
                  }`}
                >
                  {msg.text}
                </div>
                {isLastSelf && (
                  <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-400">
                    {seenNames.length > 0 ? (
                      <>
                        <CheckCheck className="h-3 w-3 text-blue-400" />
                        <span className="text-blue-300">
                          {seenNames.length === 1
                            ? 'Seen'
                            : `Seen by ${seenNames.join(', ')}`}
                        </span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3 text-zinc-500" />
                        <span>Sent</span>
                      </>
                    )}
                  </div>
                )}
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
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError('');
            }}
            placeholder="Message watch party..."
            aria-label="Chat message"
            className="flex-1 rounded-xl border border-cinema-border bg-cinema-bg px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1f2de6] text-white transition hover:bg-[#1924bd] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        {text.length >= 420 && (
          <p className="mt-1 text-right text-[10px] text-zinc-400">
            {text.length}/{ROOM_CONSTRAINTS.MAX_CHAT_LENGTH}
          </p>
        )}
      </form>
    </div>
  );
}
