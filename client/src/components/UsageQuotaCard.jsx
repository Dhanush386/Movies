import React from 'react';
import { CreditCard } from 'lucide-react';

/**
 * Displays the signed-in user's monthly movie quota or unlimited access status.
 */
export function UsageQuotaCard({ usage, quotaExhausted, onUpgrade }) {
  const isUnlimited = Boolean(usage?.isUnlimited);

  let planTitle = 'Monthly Free Plan';
  if (isUnlimited) {
    planTitle = 'Unlimited Access Active';
  } else if (usage.extraCredits > 0) {
    planTitle = `Free + ${usage.extraCredits} Extra Passes`;
  }

  let statusColorClass = 'text-[#1f2de6]';
  if (isUnlimited) {
    statusColorClass = 'text-emerald-700';
  } else if (quotaExhausted) {
    statusColorClass = 'text-red-700';
  }

  return (
    <div className="rounded-xl border border-black/10 bg-[#eef0f3] p-3.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#0b0c0e]">
          {planTitle}
        </span>
        <span className={`font-semibold ${statusColorClass}`}>
          {isUnlimited ? 'Unlimited' : `${usage.moviesRemaining} movies left`}
        </span>
      </div>

      {!isUnlimited && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
          <div
            className={`h-full rounded-full transition-all ${
              quotaExhausted ? 'bg-red-600' : 'bg-[#1f2de6]'
            }`}
            style={{
              width: `${Math.min(100, (usage.moviesUsed / usage.limit) * 100)}%`,
            }}
          />
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#5d6470]">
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
              className="inline-flex items-center gap-1 font-semibold text-[#1f2de6] hover:underline"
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
