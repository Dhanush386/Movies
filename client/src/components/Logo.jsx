import React from 'react';

export function Logo({ compact = false, showTagline = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-violet-500/35 bg-cinema-bg shadow-lg shadow-violet-600/25">
        <img
          src="/logo.png"
          alt="CineSync logo"
          className="h-full w-full rounded-xl object-cover"
        />
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-cinema-bg bg-emerald-400" />
      </div>
      <div className="flex flex-col">
        <span
          className={`font-bold tracking-tight text-white ${
            compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
          }`}
        >
          Cine<span className="cinema-gradient-text">Sync</span>
        </span>
        {showTagline && (
          <span className="text-[11px] font-medium text-zinc-400">
            Watch Together, Anywhere.
          </span>
        )}
      </div>
    </div>
  );
}
