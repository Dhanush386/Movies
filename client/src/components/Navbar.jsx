import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';

export function Navbar({ rightSlot = null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-cinema-border/60 bg-cinema-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="focus:outline-none">
          <Logo />
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          {rightSlot || (
            <>
              <Link
                to="/join"
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:bg-cinema-elevated hover:text-white"
              >
                Join Room
              </Link>
              <Link to="/create" className="btn-primary !px-4 !py-2 text-xs sm:text-sm">
                Create Room
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
