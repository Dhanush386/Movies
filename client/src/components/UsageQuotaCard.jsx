import React from 'react';
import { CreditCard } from 'lucide-react';

/**
 * Displays the signed-in user's monthly movie quota or unlimited access status.
 */
export function UsageQuotaCard({ usage, quotaExhausted, onUpgrade }) {
  const isUnlimited = Boolean(usage?.isUnlimited);

  return (
    <div className="rounded-xl border border-cinema-border bg-cinema-bg/70 p-3.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-zinc-300">
          {isUnlimited
            ? 'Unlimited Access Active'
            : usage.extraCredits > 0
            ? `Free + ${usage.extraCredits} Extra Passes`
            : 'Monthly Free Plan'}
        </span>
        <span
          className={`font-semibold ${
            isUnlimited
              ? 'text-emerald-300'
              : quotaExhausted
              ? 'text-red-300'
              : 'text-violet-300'
          }`}
        >
          {isUnlimited ? 'Unlimited' : `${usage.moviesRemaining} movies left`}
        </span>
      </div>

      {!isUnlimited && (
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
        {isUnlimited ? (
          <span>No monthly or device movie limits on your account</span>
        ) : (
          <>
            <span>
              Free used: {usage.moviesUsed}/{usage.limit} this month
            </span>
            <button
              type="button"
              onClick={onUpgrade}
              className="inline-flex items-center gap-1 font-semibold text-violet-300 hover:text-violet-200"
            >
              <CreditCard className="h-3 w-3" />
              Buy Extra Passes
            </button>
          </>
        )}
      </div>
    </div>
  );
}
