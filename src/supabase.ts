import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase = supabaseUrl && supabasePublishableKey
    ? createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
        },
    })
    : null;

export const supabaseConfigured = Boolean(supabase);
