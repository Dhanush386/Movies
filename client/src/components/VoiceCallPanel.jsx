import React from 'react';
import { AlertCircle, Mic, MicOff, PhoneCall, PhoneOff, ShieldCheck } from 'lucide-react';

function getVoiceDotClass(voiceStatus, peerInVoice) {
  if (voiceStatus === 'connected') return 'bg-emerald-400 animate-pulse';
  if (voiceStatus === 'connecting') return 'bg-amber-400 animate-pulse';
  if (peerInVoice) return 'bg-blue-400 animate-pulse';
  return 'bg-zinc-600';
}

export function VoiceCallPanel({
  inCall,
  muted,
  voiceStatus,
  voiceError,
  peerInVoice,
  e2eeMode = 'dtls-srtp',
  keyFingerprint = '',
  onStartCall,
  onToggleMute,
  onEndCall,
}) {
  const statusLabel = {
    idle: peerInVoice ? 'Friend is in voice call' : 'Voice call inactive',
    connecting: 'Connecting voice...',
    connected: 'Voice connected',
    error: 'Voice unavailable',
  }[voiceStatus];

  return (
    <div className="rounded-2xl border border-cinema-border bg-cinema-elevated/60 p-4">

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${getVoiceDotClass(voiceStatus, peerInVoice)}`}
          />
          <div>
            <h3 className="text-sm font-semibold text-white">Voice Call</h3>
            <p className="text-xs text-zinc-400">{statusLabel}</p>
          </div>
        </div>

        {!inCall ? (
          <button
            type="button"
            onClick={onStartCall}
            className="btn-primary !px-3.5 !py-2 text-xs"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {peerInVoice ? 'Join Voice' : 'Start Voice Call'}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                muted
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-cinema-border bg-cinema-bg text-zinc-100 hover:border-blue-500/50'
              }`}
            >
              {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {muted ? 'Unmute' : 'Mute'}
            </button>
            <button
              type="button"
              onClick={onEndCall}
              aria-label="End voice call"
              className="flex h-9 items-center gap-1.5 rounded-xl bg-red-600/90 px-3 text-xs font-semibold text-white transition hover:bg-red-500"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          {e2eeMode === 'aes-256-gcm'
            ? 'Auto-encrypted · E2EE (AES-256-GCM)'
            : 'Auto-encrypted · DTLS-SRTP'}
        </span>
        {e2eeMode === 'aes-256-gcm' && keyFingerprint && (
          <span className="font-mono text-zinc-400">{keyFingerprint}</span>
        )}
      </div>

      {voiceError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{voiceError}</span>
        </div>
      )}
    </div>
  );
}
