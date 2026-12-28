import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { PRICING_PLANS, QUOTA_LIMITS } from '@shared/events';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { getServerBaseUrl } from '../services/socket';
import { getDeviceHeaders } from '../utils/deviceIdentity';

function loadRazorpayScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function UpgradeModal({ open, onClose }) {
  const { user, usage, updateUsage, fetchUsage } = useAuth();
  const [loadingPlan, setLoadingPlan] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (!open) return null;

  const handleBuyPlan = async (plan) => {
    setError('');
    setSuccess('');
    setLoadingPlan(plan.id);

    try {
      const supabase = getSupabaseClient();
      const token = (await supabase?.auth.getSession())?.data?.session?.access_token;
      if (!token) {
        throw new Error('Please sign in again before purchasing.');
      }

      const deviceHeaders = await getDeviceHeaders();
      const base = getServerBaseUrl();
      const res = await fetch(`${base}/api/billing/create-checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...deviceHeaders,
        },
        body: JSON.stringify({ planId: plan.id }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not start checkout.');
      }

      if (data.provider === 'stripe' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.provider === 'razorpay') {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Could not load Razorpay checkout SDK.');
        }

        const rzp = new window.Razorpay({
          key: data.keyId,
          amount: data.amount,
          currency: data.currency,
          name: 'CineSync',
          description: plan.name,
          order_id: data.orderId,
          prefill: {
            email: user?.email || '',
          },
          theme: { color: '#8b5cf6' },
          modal: {
            ondismiss: () => setLoadingPlan(''),
          },
          handler: async (response) => {
            try {
              const verifyRes = await fetch(`${base}/api/billing/verify-razorpay`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                  ...deviceHeaders,
                },
                body: JSON.stringify({
                  orderId: response.razorpay_order_id,
                  paymentId: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                  planId: plan.id,
                }),
              });
              const verifyData = await verifyRes.json().catch(() => ({}));
              if (!verifyRes.ok || !verifyData.ok) {
                throw new Error(verifyData.error || 'Payment verification failed.');
              }
              if (verifyData.usage) {
                updateUsage(verifyData.usage);
              } else {
                await fetchUsage();
              }
              setSuccess(`${plan.name} unlocked! You can continue watching now.`);
            } catch (err) {
              setError(err.message || 'Could not verify payment.');
            }
          },
        });
        rzp.on('payment.failed', (resp) => {
          setError(
            resp?.error?.description || 'Payment failed or was declined. Please try again.'
          );
        });
        rzp.open();
      }
    } catch (err) {
      setError(err.message || 'Unable to start checkout.');
    } finally {
      setLoadingPlan('');
    }
  };

  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-w-none max-h-none items-center justify-center border-0 bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="glass-card relative w-full max-w-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upgrade modal"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl border border-black/15 bg-[#eef0f3] text-[#5d6470] hover:text-[#0b0c0e]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 flex items-center gap-3 pr-10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1f2de6]/10 text-[#1f2de6]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 id="upgrade-modal-title" className="text-xl font-medium text-[#0b0c0e]">
              Get Extra Movie Passes
            </h2>
            <p className="text-xs sm:text-sm text-[#5d6470]">
              Free plan includes {QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} movies/month.
              Pay via UPI, Cards, or Netbanking (Razorpay) to unlock more anytime.
            </p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-black/10 bg-[#eef0f3] px-4 py-3 text-xs text-[#0b0c0e] flex flex-wrap items-center justify-between gap-2">
          {usage.isUnlimited ? (
            <>
              <span>No monthly or device movie limits on your account</span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800 font-semibold">
                Unlimited Active
              </span>
            </>
          ) : (
            <>
              <span>
                Free used this month:{' '}
                <strong>
                  {usage.moviesUsed}/{usage.limit}
                </strong>
              </span>
              <span>
                Extra passes: <strong>{usage.extraCredits || 0}</strong>
              </span>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                plan.id === 'pack_15'
                  ? 'border-[#1f2de6] bg-[#1f2de6]/5'
                  : 'border-black/10 bg-[#eef0f3]/60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#1f2de6]">
                    {plan.badge}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-semibold text-[#0b0c0e]">{plan.name}</h3>
                <p className="mt-1 text-2xl font-bold text-[#0b0c0e]">
                  ₹{plan.priceInr}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[#5d6470]">
                  {plan.description}
                </p>
              </div>

              <button
                type="button"
                disabled={Boolean(loadingPlan)}
                onClick={() => handleBuyPlan(plan)}
                className="btn-primary mt-5 w-full !py-2.5 text-xs"
              >
                {loadingPlan === plan.id ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Opening...
                  </>
                ) : (
                  <>
                    <CreditCard className="h-3.5 w-3.5" />
                    Buy Now
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-600/25 bg-red-50 p-3.5 text-xs sm:text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <output
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>{success}</span>
          </output>
        )}
      </div>
    </dialog>
  );
}
