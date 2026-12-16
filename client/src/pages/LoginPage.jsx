import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { QUOTA_LIMITS } from '@shared/events';
import { Navbar } from '../components/Navbar';
import { SpatialStage3D } from '../components/SpatialStage3D';
import { TiltPanel3D } from '../components/TiltPanel3D';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, authEnabled, signIn, signUp } = useAuth();

  const redirectTo =
    searchParams.get('redirect') || location.state?.from || '/create';

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [navigate, redirectTo, user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.trim().length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password.length > 128) {
      setError('Password must be 128 characters or fewer.');
      return;
    }

    setError('');
    setNotice('');
    setSubmitting(true);

    try {
      if (mode === 'signin') {
        await signIn(trimmedEmail, password);
        navigate(redirectTo, { replace: true });
      } else {
        const res = await signUp(trimmedEmail, password);
        if (res?.session) {
          navigate(redirectTo, { replace: true });
        } else {
          setNotice(
            'Account created! Please check your email inbox to confirm your email address, then sign in.'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-[#eef0f3] text-[#0b0c0e]">
      <SpatialStage3D
        effect="orb-sphere"
        theme="light"
        seed="21"
        className="fixed inset-0 z-0 opacity-75"
      />
      <Navbar />

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <TiltPanel3D>
            <div className="glass-card p-6 sm:p-8">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1f2de6]/10 text-[#1f2de6]">
                <Film className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-medium text-[#0b0c0e] sm:text-2xl">
                  {mode === 'signin' ? 'Sign In to CineSync' : 'Create Free Account'}
                </h1>
                <p className="text-xs sm:text-sm text-[#5d6470]">
                  {QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free watch parties every month
                </p>
              </div>
            </div>

            <div className="mb-5 flex items-center gap-2 rounded-xl border border-[#1f2de6]/20 bg-[#1f2de6]/5 px-3.5 py-2.5 text-xs text-[#0b0c0e]">
              <Sparkles className="h-4 w-4 shrink-0 text-[#1f2de6]" />
              <span>
                Free Plan includes <strong>{QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} movies/month</strong> per
                account &amp; device.
              </span>
            </div>

            {/* Mode Switch */}
            <div className="mb-5 grid grid-cols-2 rounded-xl border border-black/10 bg-[#eef0f3] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'signin'
                    ? 'bg-[#1f2de6] text-white'
                    : 'text-[#5d6470] hover:text-[#0b0c0e]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'signup'
                    ? 'bg-[#1f2de6] text-white'
                    : 'text-[#5d6470] hover:text-[#0b0c0e]'
                }`}
              >
                Sign Up Free
              </button>
            </div>

            {!authEnabled && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-amber-600/25 bg-amber-50 p-3 text-xs text-amber-900"
              >
                Running in local mode without Supabase Auth keys. Add{' '}
                <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> to enable account login.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-sm font-medium text-[#0b0c0e]"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5d6470]" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    maxLength={120}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="you@gmail.com"
                    className="w-full rounded-xl border border-black/15 bg-white py-3 pl-10 pr-4 text-sm text-[#0b0c0e] placeholder-[#5d6470]/60 focus:border-[#1f2de6] focus:outline-none focus:ring-2 focus:ring-[#1f2de6]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-sm font-medium text-[#0b0c0e]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5d6470]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'signin' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    maxLength={128}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-black/15 bg-white py-3 pl-10 pr-11 text-sm text-[#0b0c0e] placeholder-[#5d6470]/60 focus:border-[#1f2de6] focus:outline-none focus:ring-2 focus:ring-[#1f2de6]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5d6470] hover:text-[#0b0c0e]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {notice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-600/25 bg-red-50 p-3.5 text-xs sm:text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !authEnabled}
                className="btn-primary w-full py-3.5 text-base"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === 'signin' ? 'Signing In...' : 'Creating Account...'}
                  </>
                ) : mode === 'signin' ? (
                  'Sign In'
                ) : (
                  'Create Free Account'
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#5d6470]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>
                Protected per device &amp; account • {QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free movies/month
              </span>
            </div>
            </div>
          </TiltPanel3D>
        </div>
      </main>
    </div>
  );
}
