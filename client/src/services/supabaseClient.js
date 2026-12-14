import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export function isSupabaseClientConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

let supabaseClient = null;

export function getSupabaseClient() {
  if (!isSupabaseClientConfigured()) {
    return null;
  }
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: { eventsPerSecond: 30 },
      },
    });
  }
  return supabaseClient;
}
