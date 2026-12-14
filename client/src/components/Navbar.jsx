import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Film, LogIn, LogOut } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';

export function Navbar({ rightSlot = null }) {
  const navigate = useNavigate();
  const { authEnabled, user, usage, signOut } = useAuth();

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-cinema-border/60 bg-cinema-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="focus:outline-none shrink-0">
          <Logo />
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          {rightSlot || (
            <>
              {authEnabled && user ? (
                <>
                  <span
                    title={`${usage.moviesRemaining} of ${usage.limit} free movies remaining this month`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      usage.moviesRemaining > 1
                        ? 'border-violet-500/30 bg-violet-500/10 text-violet-300'
                        : usage.moviesRemaining === 1
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-red-500/40 bg-red-500/15 text-red-300'
                    }`}
                  >
                    <Film className="h-3 w-3" />
                    <span>
                      {usage.moviesRemaining}/{usage.limit} free
                    </span>
                  </span>
                  <span className="hidden md:inline max-w-[160px] truncate text-xs text-zinc-400">
                    {user.email}
                  </span>
                  <Link
                    to="/join"
                    className="hidden sm:inline-flex rounded-xl px-3 py-2 text-sm font-medium text-zinc-300 transition hover:bg-cinema-elevated hover:text-white"
                  >
                    Join
                  </Link>
                  <Link to="/create" className="btn-primary !px-3.5 !py-2 text-xs sm:text-sm">
                    Create
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Sign Out"
                    aria-label="Sign Out"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-cinema-border bg-cinema-elevated text-zinc-300 transition hover:border-red-500/40 hover:text-red-300"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/join"
                    className="rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-zinc-300 transition hover:bg-cinema-elevated hover:text-white"
                  >
                    Join Room
                  </Link>
                  <Link to="/create" className="btn-primary !px-3.5 !py-2 text-xs sm:text-sm">
                    Create Room
                  </Link>
                  {authEnabled && (
                    <Link
                      to="/login"
                      className="btn-secondary !px-3 !py-2 text-xs sm:text-sm"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Sign In</span>
                    </Link>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
