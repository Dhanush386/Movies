import React from 'react';
import { Crown, Mic, MicOff, Shield, UserMinus, Users } from 'lucide-react';
import { ROOM_CONSTRAINTS, ROLES } from '@shared/events';

export function ParticipantsPanel({
  participants,
  currentParticipantId,
  isHost,
  settings,
  onToggleGuestControl,
  onKickGuest,
}) {
  const guests = participants.filter((p) => p.role === ROLES.GUEST);
  const maxParticipants =
    settings?.maxParticipants || ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
        <span className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-violet-400" />
          Watchers ({participants.length}/{maxParticipants})
        </span>
      </div>

      <div className="space-y-2.5">
        {participants.map((p) => {
          const isSelf = p.id === currentParticipantId;
          return (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-cinema-border bg-cinema-elevated/60 px-3.5 py-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      p.online ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  <span className="truncate text-sm font-semibold text-white">
                    {p.displayName} {isSelf && '(You)'}
                  </span>
                  {p.role === ROLES.HOST && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300">
                      <Crown className="h-2.5 w-2.5" />
                      Host
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {p.online ? 'Online' : 'Reconnecting...'} • Status:{' '}
                  {String(p.streamStatus || 'idle').replace(/_/g, ' ')}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {p.voiceActive && (
                  <span
                    title={p.voiceMuted ? 'Voice muted' : 'Speaking in voice'}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      p.voiceMuted
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {p.voiceMuted ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </span>
                )}
                {isHost && p.role === ROLES.GUEST && (
                  <button
                    type="button"
                    onClick={() => onKickGuest(p.id)}
                    title={`Remove ${p.displayName}`}
                    aria-label={`Remove ${p.displayName}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {guests.length === 0 && (
          <div className="rounded-xl border border-dashed border-cinema-border p-4 text-center text-xs text-zinc-400">
            Waiting for friends to join with the room code.
          </div>
        )}
      </div>

      {isHost && (
        <div className="space-y-3 border-t border-cinema-border/70 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Shield className="h-3.5 w-3.5 text-violet-400" />
            Host Controls
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-cinema-border bg-cinema-bg/60 px-3.5 py-2.5 text-xs text-zinc-200">
            <span>Allow guests to control playback</span>
            <input
              type="checkbox"
              checked={Boolean(settings?.guestCanControlPlayback)}
              onChange={(e) => onToggleGuestControl(e.target.checked)}
              className="h-4 w-4 accent-violet-500"
            />
          </label>
        </div>
      )}
    </div>
  );
}
