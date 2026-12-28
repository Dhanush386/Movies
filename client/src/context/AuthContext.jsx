import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { QUOTA_LIMITS } from '@shared/events';
import {
  getSupabaseClient,
  isSupabaseClientConfigured,
} from '../services/supabaseClient';
import { getServerBaseUrl } from '../services/socket';
import { getDeviceHeaders } from '../utils/deviceIdentity';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const authEnabled = isSupabaseClientConfigured();
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(authEnabled);
  const [usage, setUsage] = useState({
    limit: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
    moviesUsed: 0,
    freeRemaining: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
    extraCredits: 0,
    isUnlimited: false,
    unlimitedUntil: null,
    moviesRemaining: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
    monthKey: '',
    resetsAt: '',
  });
  const [usageLoading, setUsageLoading] = useState(false);

  const fetchUsage = useCallback(
    async (accessToken = null) => {
      if (!authEnabled) return null;
      const supabase = getSupabaseClient();
      const token =
        accessToken || (await supabase?.auth.getSession())?.data?.session?.access_token;
      if (!token) return null;

      setUsageLoading(true);
      try {
        const deviceHeaders = await getDeviceHeaders();
        const base = getServerBaseUrl();
        const res = await fetch(`${base}/api/account/usage`, {
          headers: {
            Authorization: `Bearer ${token}`,
            ...deviceHeaders,
          },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.usage) {
          setUsage(data.usage);
          return data.usage;
        }
        return null;
      } catch {
        return null;
      } finally {
        setUsageLoading(false);
      }
    },
    [authEnabled]
  );

  useEffect(() => {
    if (!authEnabled) {
      setLoading(false);
      return undefined;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const nextSession = data?.session || null;
      setSession(nextSession);
      setUser(nextSession?.user || null);
      setLoading(false);
      if (nextSession?.access_token) {
        fetchUsage(nextSession.access_token);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession || null);
      setUser(nextSession?.user || null);
      setLoading(false);
      if (nextSession?.access_token) {
        fetchUsage(nextSession.access_token);
      } else {
        setUsage({
          limit: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
          moviesUsed: 0,
          freeRemaining: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
          extraCredits: 0,
          isUnlimited: false,
          unlimitedUntil: null,
          moviesRemaining: QUOTA_LIMITS.FREE_MOVIES_PER_MONTH,
          monthKey: '',
          resetsAt: '',
        });
      }
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, [authEnabled, fetchUsage]);

  const signIn = useCallback(async (email, password) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Authentication requires Supabase configuration.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    return data;
  }, []);

  const signUp = useCallback(async (email, password) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Authentication requires Supabase configuration.');
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) throw error;
    return data;
  }, []);

  const signInWithGoogle = useCallback(async (redirectPath = '/create') => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Authentication requires Supabase configuration.');
    }
    const safeRedirect = redirectPath?.startsWith('/') ? redirectPath : '/create';
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${safeRedirect}`,
      },
    });
    if (error) throw error;
    return data;
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
  }, []);

  const contextValue = useMemo(
    () => ({
      authEnabled,
      user,
      session,
      loading,
      usage,
      usageLoading,
      fetchUsage,
      updateUsage: setUsage,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
    }),
    [authEnabled, user, session, loading, usage, usageLoading, fetchUsage, signIn, signUp, signInWithGoogle, signOut]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
