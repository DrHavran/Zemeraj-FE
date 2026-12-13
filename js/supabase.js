// Shared Supabase client.
// The publishable key is intentionally public; never put a secret key here.
// The SDK is pinned to a single version and loaded from a CDN.

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
