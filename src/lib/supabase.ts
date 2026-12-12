/** Supabase client, loaded only when the player uses an account (keeps the first load light). */
import { createClient } from '@supabase/supabase-js';

export const AUTH_KEY = 'ljc-auth';

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY },
});
