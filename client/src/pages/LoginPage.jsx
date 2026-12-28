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

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, authEnabled, signIn, signUp, signInWithGoogle } = useAuth();

  const redirectTo =
    searchParams.get('redirect') || location.state?.from || '/create';

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [navigate, redirectTo, user]);

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle(redirectTo);
    } catch (err) {
      setGoogleLoading(false);
      setError(
        err?.message ||
          'Google sign-in failed. Make sure Google provider is enabled in Supabase.'
      );
    }
  };

  const isValidEmail = (val) => {
    if (val.length > 254 || /\s/.test(val)) return false;
    const at = val.indexOf('@');
    if (at <= 0 || at !== val.lastIndexOf('@')) return false;
    const domain = val.slice(at + 1);
    const dot = domain.indexOf('.');
    return dot > 0 && dot < domain.length - 1;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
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

              {/* One-Tap Google OAuth Button */}
              <button
                type="button"
                disabled={!authEnabled || googleLoading || submitting}
                onClick={handleGoogleSignIn}
                className="btn-secondary w-full py-3 text-sm font-semibold"
              >
                {googleLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting to Google...
                  </>
                ) : (
                  <>
                    <GoogleIcon />
                    Continue with Google
                  </>
                )}
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-black/10" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#5d6470]">
                  or with email
                </span>
                <div className="h-px flex-1 bg-black/10" />
              </div>

              {/* Mode Switch */}
              <div className="mb-5 grid grid-cols-2 rounded-xl border border-black/10 bg-[#eef0f3] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                    setNotice('');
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
                    setNotice('');
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    mode === 'signup'
                      ? 'bg-[#1f2de6] text-white'
                      : 'text-[#5d6470] hover:text-[#0b0c0e]'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              {!authEnabled && (
                <output
                  className="mb-4 block rounded-xl border border-amber-600/25 bg-amber-50 p-3 text-xs text-amber-900"
                >
                  Running in local mode without Supabase Auth keys. Add{' '}
                  <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> to enable account login.
                </output>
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
                  <output
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-600/25 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>{notice}</span>
                  </output>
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
                  disabled={submitting || googleLoading || !authEnabled}
                  className="btn-primary w-full py-3.5 text-base"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {mode === 'signin' ? 'Signing In...' : 'Creating Account...'}
                    </>
                  ) : (
                    <span>{mode === 'signin' ? 'Sign In' : 'Create Free Account'}</span>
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
