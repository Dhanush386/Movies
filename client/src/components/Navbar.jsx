import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Film, LogOut } from 'lucide-react';
import { Logo } from './Logo';
import { UpgradeModal } from './UpgradeModal';
import { useAuth } from '../context/AuthContext';

export function Navbar({ rightSlot = null, tone = 'light' }) {
  const navigate = useNavigate();
  const { authEnabled, user, usage, signOut } = useAuth();
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const isDark = tone === 'dark';

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const quotaText = usage.isUnlimited
    ? 'Unlimited'
    : usage.extraCredits > 0
    ? `${usage.freeRemaining || 0}/${usage.limit} + ${usage.extraCredits} extra`
    : `${usage.moviesRemaining}/${usage.limit} free`;

  const badgeToneClass = isDark
    ? usage.moviesRemaining > 1
      ? 'border-blue-400/35 bg-blue-500/15 text-blue-200'
      : usage.moviesRemaining === 1
      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
      : 'border-red-400/40 bg-red-500/15 text-red-200'
    : usage.isUnlimited
    ? 'border-emerald-600/30 bg-emerald-50 text-emerald-800'
    : usage.moviesRemaining > 1
    ? 'border-[#1f2de6]/25 bg-[#1f2de6]/10 text-[#1f2de6]'
    : usage.moviesRemaining === 1
    ? 'border-amber-600/30 bg-amber-50 text-amber-800'
    : 'border-red-600/30 bg-red-50 text-red-700';

  return (
    <>
      <header
        className={`sticky top-0 z-40 border-b ${
          isDark
            ? 'border-cinema-border bg-cinema-bg text-[#eef0f3]'
            : 'border-black/10 bg-[#eef0f3] text-[#0b0c0e]'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          <Link to="/" className="focus:outline-none shrink-0">
            <Logo tone={tone} />
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {rightSlot || (
              <>
                {authEnabled && user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setUpgradeOpen(true)}
                      title="View monthly quota or get extra movie passes"
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 sm:px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition hover:opacity-90 ${badgeToneClass}`}
                    >
                      <Film className="h-3 w-3 shrink-0" />
                      <span className="sm:hidden">
                        {usage.isUnlimited
                          ? '∞'
                          : `${usage.moviesRemaining}/${usage.limit}`}
                      </span>
                      <span className="hidden sm:inline">{quotaText}</span>
                    </button>
                    <span
                      className={`hidden md:inline max-w-[160px] truncate text-xs ${
                        isDark ? 'text-zinc-400' : 'text-[#5d6470]'
                      }`}
                    >
                      {user.email}
                    </span>
                    <Link
                      to="/join"
                      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium transition ${
                        isDark
                          ? 'text-zinc-200 hover:bg-cinema-elevated hover:text-white'
                          : 'text-[#0b0c0e] hover:bg-[#e2e5ea]'
                      }`}
                    >
                      <span className="sm:hidden">Join</span>
                      <span className="hidden sm:inline">Join Room</span>
                    </Link>
                    <Link
                      to="/create"
                      className="btn-primary shrink-0 whitespace-nowrap !px-2.5 sm:!px-3.5 !py-1.5 sm:!py-2 text-xs sm:text-sm"
                    >
                      <span className="sm:hidden">Create</span>
                      <span className="hidden sm:inline">Create Room</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      aria-label="Sign out"
                      title="Sign out"
                      className={`inline-flex shrink-0 items-center justify-center rounded-lg border p-1.5 sm:p-2 transition ${
                        isDark
                          ? 'border-cinema-border bg-cinema-elevated text-zinc-300 hover:text-white'
                          : 'border-black/15 bg-white text-[#5d6470] hover:border-black/30 hover:text-[#0b0c0e]'
                      }`}
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      to="/join"
                      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium transition ${
                        isDark
                          ? 'text-zinc-300 hover:bg-cinema-elevated hover:text-white'
                          : 'text-[#0b0c0e] hover:bg-[#e2e5ea]'
                      }`}
                    >
                      Join Room
                    </Link>
                    <Link
                      to="/create"
                      className="btn-primary shrink-0 whitespace-nowrap !px-3 sm:!px-3.5 !py-1.5 sm:!py-2 text-xs sm:text-sm"
                    >
                      Create Room
                    </Link>
                    {authEnabled && (
                      <Link
                        to="/login"
                        className="btn-secondary shrink-0 whitespace-nowrap !px-2.5 sm:!px-3 !py-1.5 sm:!py-2 text-xs sm:text-sm"
                      >
                        Sign In
                      </Link>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </header>
      <UpgradeModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </>
  );
}
