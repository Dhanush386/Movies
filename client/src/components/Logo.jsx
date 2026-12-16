import React from 'react';

export function Logo({ compact = false, showTagline = false, tone = 'light' }) {
  const isDark = tone === 'dark';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border ${
          isDark
            ? 'border-white/15 bg-cinema-surface'
            : 'border-black/15 bg-[#0b0c0e]'
        }`}
      >
        <img
          src="/favicon.svg"
          alt="CineSync logo"
          className="h-full w-full rounded-xl object-cover"
        />
      </div>
      <div className="flex flex-col">
        <span
          className={`font-medium tracking-tight ${
            compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
          } ${isDark ? 'text-[#eef0f3]' : 'text-[#0b0c0e]'}`}
        >
          Cine<span className={isDark ? 'text-blue-400' : 'text-[#1f2de6]'}>Sync</span>
        </span>
        {showTagline && (
          <span
            className={`text-[11px] font-medium ${
              isDark ? 'text-zinc-400' : 'text-[#5d6470]'
            }`}
          >
            Watch Together, Anywhere.
          </span>
        )}
      </div>
    </div>
  );
}
