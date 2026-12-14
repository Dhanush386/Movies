import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Film,
  Loader2,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { UpgradeModal } from '../components/UpgradeModal';
import { useAuth } from '../context/AuthContext';
import { useWatchParty } from '../context/WatchPartyContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { getServerBaseUrl } from '../services/socket';
import { getDeviceHeaders } from '../utils/deviceIdentity';

export function CreateRoomPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { authEnabled, usage, fetchUsage, updateUsage } = useAuth();
  const { createRoom, room, socketConnected } = useWatchParty();

  const quotaExhausted = authEnabled && usage.moviesRemaining <= 0;

  const [displayName, setDisplayName] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(6);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Verify Stripe Checkout return session if redirected back from Stripe
  useEffect(() => {
    const status = searchParams.get('payment_status');
    const sessionId = searchParams.get('session_id');
    if (!authEnabled || status !== 'success' || !sessionId) return;

    (async () => {
      try {
        const supabase = getSupabaseClient();
        const token = (await supabase?.auth.getSession())?.data?.session?.access_token;
        if (!token) return;
        const deviceHeaders = await getDeviceHeaders();
        const base = getServerBaseUrl();
        const res = await fetch(`${base}/api/billing/verify-stripe-session`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...deviceHeaders,
          },
          body: JSON.stringify({ sessionId }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          if (data.usage) updateUsage(data.usage);
          else await fetchUsage();
          setPaymentNotice('Payment verified! Extra movie passes are now active on your account.');
        }
      } catch {
        // Ignore
      } finally {
        setSearchParams({}, { replace: true });
      }
    })();
  }, [authEnabled, fetchUsage, searchParams, setSearchParams, updateUsage]);

  const createdRoom = room?.code ? room : null;

  const inviteUrl = createdRoom
    ? `${window.location.origin}/join/${createdRoom.code}`
    : '';

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('Please enter your display name.');
      return;
    }

    setError('');
    setCreating(true);
    try {
      await createRoom(trimmed, maxParticipants);
      if (authEnabled) fetchUsage();
    } catch (err) {
      if (authEnabled && (err.code === 'QUOTA_EXCEEDED' || err.code === 'DEVICE_QUOTA_EXCEEDED')) {
        fetchUsage();
      }
      setError(err.message || 'Could not create watch room. Check server connection.');
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyCode() {
    if (!createdRoom) return;
    try {
      await navigator.clipboard.writeText(createdRoom.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setError('Clipboard access failed. You can copy the room code manually.');
    }
  }

  async function handleShareInvite() {
    if (!createdRoom) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join my CineSync Watch Party',
          text: `Join my CineSync movie night! Room code: ${createdRoom.code}`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError('Could not copy invitation link.');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-cinema-bg">
      <Navbar />

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-lg">
          {!createdRoom ? (
            <div className="glass-card p-6 sm:p-8">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                  <Film className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-white sm:text-2xl">
                    Create a Watch Room
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Host a private movie screening for friends directly from your device
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {paymentNotice && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-300"
                  >
                    <Check className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{paymentNotice}</span>
                  </div>
                )}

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
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-400">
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
                    htmlFor="host-display-name"
                    className="mb-2 block text-sm font-medium text-zinc-200"
                  >
                    Your Display Name
                  </label>
                  <input
                    id="host-display-name"
                    type="text"
                    maxLength={32}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="e.g. Alex"
                    autoFocus
                    className="w-full rounded-xl border border-cinema-border bg-cinema-bg px-4 py-3 text-base text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                  />
                </div>

                <div>
                  <label
                    htmlFor="room-max-participants"
                    className="mb-2 block text-sm font-medium text-zinc-200"
                  >
                    Max Watchers
                  </label>
                  <select
                    id="room-max-participants"
                    value={maxParticipants}
                    onChange={(e) => setMaxParticipants(Number.parseInt(e.target.value, 10))}
                    className="w-full rounded-xl border border-cinema-border bg-cinema-bg px-4 py-3 text-sm text-white focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                  >
                    <option value={2}>2 people (1-on-1 private)</option>
                    <option value={4}>4 people (small group)</option>
                    <option value={6}>6 people (watch party)</option>
                    <option value={10}>10 people (max P2P group)</option>
                  </select>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    Your laptop uploads one stream per guest — 2 to 5 watchers works smoothest.
                  </p>
                </div>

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
                        Monthly free limit reached ({usage.limit}/{usage.limit} movies used
                        on this account or device). Buy extra movie passes to keep watching!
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
                  disabled={creating || quotaExhausted}
                  className="btn-primary w-full py-3.5 text-base"
                >
                  {creating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating Room Code...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate Private Room
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center gap-2 text-xs text-zinc-500">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      socketConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  {socketConnected
                    ? 'Connected to CineSync signaling server'
                    : 'Connecting to signaling server...'}
                </div>
              </form>
            </div>
          ) : (
            <div className="glass-card p-6 sm:p-8">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Private Room Ready
              </div>

              <h1 className="text-2xl font-bold text-white">Share Your Room Code</h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                Send this 6-character code or link to your friend so they can join from their
                mobile browser.
              </p>

              <div className="mt-6 rounded-2xl border border-violet-500/30 bg-cinema-bg/90 p-5 text-center">
                <span className="text-xs font-medium uppercase tracking-widest text-zinc-400">
                  Room Code
                </span>
                <div
                  data-testid="generated-room-code"
                  className="mt-2 font-mono text-4xl font-extrabold tracking-[0.28em] text-white sm:text-5xl"
                >
                  {createdRoom.code}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="btn-secondary w-full"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      Copied Code
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy Code
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShareInvite}
                  className="btn-secondary w-full"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      Invite Link Copied
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      Share Invitation
                    </>
                  )}
                </button>
              </div>

              <div className="mt-4 rounded-xl border border-cinema-border bg-cinema-bg/60 px-3.5 py-2.5 text-xs text-zinc-400 break-all">
                {inviteUrl}
              </div>

              <button
                type="button"
                onClick={() => navigate(`/room/${createdRoom.code}`)}
                className="btn-primary mt-6 w-full py-3.5 text-base"
              >
                Enter Watch Room &amp; Select Movie
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </main>
      <UpgradeModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </div>
  );
}
