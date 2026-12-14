import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, CreditCard, Loader2, Users } from 'lucide-react';
import { ROOM_CONSTRAINTS } from '@shared/events';
import { Navbar } from '../components/Navbar';
import { UpgradeModal } from '../components/UpgradeModal';
import { useAuth } from '../context/AuthContext';
import { useWatchParty } from '../context/WatchPartyContext';
import { fetchRoomStatus } from '../services/socket';
import { normalizeRoomCode } from '../utils/formatters';

export function JoinRoomPage() {
  const { code: urlCode } = useParams();
  const navigate = useNavigate();
  const { authEnabled, usage, fetchUsage } = useAuth();
  const { joinRoom } = useWatchParty();

  const quotaExhausted = authEnabled && usage.moviesRemaining <= 0;

  const [displayName, setDisplayName] = useState('');
  const [roomCode, setRoomCode] = useState(normalizeRoomCode(urlCode || ''));
  const [roomPreview, setRoomPreview] = useState(null);
  const [checkingRoom, setCheckingRoom] = useState(false);
  const [joining, setJoining] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (urlCode) {
      setRoomCode(normalizeRoomCode(urlCode));
    }
  }, [urlCode]);

  useEffect(() => {
    let active = true;
    if (roomCode.length !== ROOM_CONSTRAINTS.CODE_LENGTH) {
      setRoomPreview(null);
      return undefined;
    }

    setCheckingRoom(true);
    fetchRoomStatus(roomCode)
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok && data.exists) {
          setRoomPreview(data);
          if (!data.hasSpace) {
            setError(
              `This room is currently full (${data.participantCount || data.maxParticipants || 2}/${data.maxParticipants || 2} participants).`
            );
          } else {
            setError('');
          }
        } else {
          setRoomPreview({ exists: false });
          setError(data?.error || 'Room not found. Double-check the 6-character code.');
        }
      })
      .catch(() => {
        if (!active) return;
        setRoomPreview(null);
      })
      .finally(() => {
        if (active) setCheckingRoom(false);
      });

    return () => {
      active = false;
    };
  }, [roomCode]);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedName = displayName.trim();
    const normalizedCode = normalizeRoomCode(roomCode);

    if (!trimmedName) {
      setError('Please enter your display name.');
      return;
    }

    if (!ROOM_CONSTRAINTS.CODE_REGEX.test(normalizedCode)) {
      setError('Room code must be exactly 6 characters.');
      return;
    }

    setError('');
    setJoining(true);
    try {
      const res = await joinRoom(normalizedCode, trimmedName);
      if (authEnabled) fetchUsage();
      navigate(`/room/${res.room.code}`);
    } catch (err) {
      if (authEnabled && (err.code === 'QUOTA_EXCEEDED' || err.code === 'DEVICE_QUOTA_EXCEEDED')) {
        fetchUsage();
      }
      setError(err.message || 'Unable to join room.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-cinema-bg">
      <Navbar />

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="glass-card p-6 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white sm:text-2xl">
                  Join a Watch Room
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400">
                  Enter your name and the 6-character code from the host
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {authEnabled && (
                <div className="rounded-xl border border-cinema-border bg-cinema-bg/70 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">
                      {usage.isUnlimited
                        ? 'Unlimited Pass Active'
                        : usage.extraCredits > 0
                        ? `Free + ${usage.extraCredits} Extra Passes`
                        : 'Monthly Free Plan'}
                    </span>
                    <span
                      className={`font-semibold ${
                        quotaExhausted ? 'text-red-300' : 'text-violet-300'
                      }`}
                    >
                      {usage.isUnlimited
                        ? 'Unlimited'
                        : `${usage.moviesRemaining} movies left`}
                    </span>
                  </div>
                  {!usage.isUnlimited && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cinema-elevated">
                      <div
                        className={`h-full rounded-full transition-all ${
                          quotaExhausted ? 'bg-red-500' : 'bg-violet-500'
                        }`}
                        style={{
                          width: `${Math.min(100, (usage.moviesUsed / usage.limit) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      Free used: {usage.moviesUsed}/{usage.limit} this month
                    </span>
                    <button
                      type="button"
                      onClick={() => setUpgradeOpen(true)}
                      className="inline-flex items-center gap-1 font-semibold text-violet-300 hover:text-violet-200"
                    >
                      <CreditCard className="h-3 w-3" />
                      Buy Extra Passes
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="guest-display-name"
                  className="mb-2 block text-sm font-medium text-zinc-200"
                >
                  Your Display Name
                </label>
                <input
                  id="guest-display-name"
                  type="text"
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (error && !roomPreview?.exists) setError('');
                  }}
                  placeholder="e.g. Sam"
                  autoFocus={!urlCode}
                  className="w-full rounded-xl border border-cinema-border bg-cinema-bg px-4 py-3 text-base text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              <div>
                <label
                  htmlFor="join-room-code"
                  className="mb-2 block text-sm font-medium text-zinc-200"
                >
                  6-Character Room Code
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={6}
                  value={roomCode}
                  onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
                  placeholder="ABC123"
                  className="w-full rounded-xl border border-cinema-border bg-cinema-bg px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.3em] text-white placeholder-zinc-600 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              {checkingRoom && (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
                  Checking room availability...
                </div>
              )}

              {roomPreview?.exists && roomPreview.hasSpace && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">
                      Hosted by {roomPreview.hostName}
                    </p>
                    {roomPreview.movieTitle && (
                      <p className="mt-0.5 text-xs text-emerald-200/80">
                        Movie queued: {roomPreview.movieTitle}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {quotaExhausted && (
                <div
                  role="alert"
                  className="flex flex-col gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Monthly free limit reached ({usage.limit}/{usage.limit} movies used on
                      this account or device). Buy extra movie passes to keep watching!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUpgradeOpen(true)}
                    className="btn-primary !py-2 text-xs self-start"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Get Extra Movies (from ₹49)
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  joining ||
                  quotaExhausted ||
                  (roomPreview?.exists && !roomPreview.hasSpace)
                }
                className="btn-primary w-full py-3.5 text-base"
              >
                {joining ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Joining Watch Room...
                  </>
                ) : (
                  <>
                    Join Watch Party
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </main>
      <UpgradeModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </div>
  );
}
