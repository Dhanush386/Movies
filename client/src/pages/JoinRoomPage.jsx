import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, CreditCard, Loader2, Users } from 'lucide-react';
import { ROOM_CONSTRAINTS } from '@shared/events';
import { Navbar } from '../components/Navbar';
import { SpatialStage3D } from '../components/SpatialStage3D';
import { TiltPanel3D } from '../components/TiltPanel3D';
import { UpgradeModal } from '../components/UpgradeModal';
import { UsageQuotaCard } from '../components/UsageQuotaCard';
import { useAuth } from '../context/AuthContext';
import { useWatchParty } from '../context/WatchPartyContext';
import { fetchRoomStatus } from '../services/socket';
import { normalizeRoomCode } from '../utils/formatters';
import { extractKeyFromHash } from '../utils/chatCrypto';

export function JoinRoomPage() {
  const { code: urlCode } = useParams();
  const navigate = useNavigate();
  const { authEnabled, usage, fetchUsage } = useAuth();
  const { joinRoom } = useWatchParty();

  const quotaExhausted = authEnabled && !usage.isUnlimited && usage.moviesRemaining <= 0;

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
      const inviteKey =
        typeof window !== 'undefined' ? extractKeyFromHash(window.location.hash) : null;
      const res = await joinRoom(normalizedCode, trimmedName, inviteKey);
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
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-[#eef0f3] text-[#0b0c0e]">
      <SpatialStage3D
        effect="dotted-globe"
        theme="light"
        seed="13"
        className="fixed inset-0 z-0 opacity-70"
      />
      <Navbar />

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <TiltPanel3D>
            <div className="glass-card p-6 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1f2de6]/10 text-[#1f2de6]">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-medium text-[#0b0c0e] sm:text-2xl">
                  Join a Watch Room
                </h1>
                <p className="text-xs sm:text-sm text-[#5d6470]">
                  Enter your name and the 6-character code from the host
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {authEnabled && (
                <UsageQuotaCard
                  usage={usage}
                  quotaExhausted={quotaExhausted}
                  onUpgrade={() => setUpgradeOpen(true)}
                />
              )}

              <div>
                <label
                  htmlFor="guest-display-name"
                  className="mb-2 block text-sm font-medium text-[#0b0c0e]"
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
                  className="w-full rounded-xl border border-black/15 bg-white px-4 py-3 text-base text-[#0b0c0e] placeholder-[#5d6470]/60 focus:border-[#1f2de6] focus:outline-none focus:ring-2 focus:ring-[#1f2de6]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="join-room-code"
                  className="mb-2 block text-sm font-medium text-[#0b0c0e]"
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
                  className="w-full rounded-xl border border-black/15 bg-white px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.3em] text-[#0b0c0e] placeholder-[#5d6470]/50 focus:border-[#1f2de6] focus:outline-none focus:ring-2 focus:ring-[#1f2de6]/20"
                />
              </div>

              {checkingRoom && (
                <div className="flex items-center gap-2 text-xs text-[#5d6470]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1f2de6]" />
                  Checking room availability...
                </div>
              )}

              {roomPreview?.exists && roomPreview.hasSpace && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-medium">
                      Hosted by {roomPreview.hostName}
                    </p>
                    {roomPreview.movieTitle && (
                      <p className="mt-0.5 text-xs text-emerald-700">
                        Movie queued: {roomPreview.movieTitle}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-600/25 bg-red-50 p-3.5 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {quotaExhausted && (
                <div
                  role="alert"
                  className="flex flex-col gap-2.5 rounded-xl border border-red-600/25 bg-red-50 p-3.5 text-sm text-red-800"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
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
          </TiltPanel3D>
        </div>
      </main>
      <UpgradeModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </div>
  );
}
