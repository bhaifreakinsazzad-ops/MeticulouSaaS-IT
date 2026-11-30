import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthCapabilities } from '../domain/types';

function readEnv(key: string): string {
  try {
    let val: string | undefined;
    switch (key) {
      case 'VITE_SUPABASE_URL':
        // Primary: VITE_SUPABASE_URL. Fallback: legacy VITE_PUBLIC_SUPABASE_URL (CIO Directive Section 6.1)
        val = import.meta.env?.VITE_SUPABASE_URL ?? import.meta.env?.VITE_PUBLIC_SUPABASE_URL;
        break;
      case 'VITE_SUPABASE_ANON_KEY':
        // Primary: VITE_SUPABASE_ANON_KEY. Fallback: legacy VITE_PUBLIC_SUPABASE_ANON_KEY (CIO Directive Section 6.1)
        val = import.meta.env?.VITE_SUPABASE_ANON_KEY ?? import.meta.env?.VITE_PUBLIC_SUPABASE_ANON_KEY;
        break;
      case 'VITE_ENABLE_GOOGLE_OAUTH':
        val = import.meta.env?.VITE_ENABLE_GOOGLE_OAUTH;
        break;
      case 'VITE_ENABLE_PHONE_OTP':
        val = import.meta.env?.VITE_ENABLE_PHONE_OTP;
        break;
      default:
        val = undefined;
    }
    if (typeof val === 'string') {
      return val.trim();
    }
  } catch {
    // ignore non-Vite test runtime
  }
  if (typeof process !== 'undefined' && process.env) {
    if (typeof process.env[key] === 'string' && process.env[key]!.trim()) {
      return process.env[key]!.trim();
    }
    if (key === 'VITE_SUPABASE_URL' && typeof process.env.VITE_PUBLIC_SUPABASE_URL === 'string') {
      return process.env.VITE_PUBLIC_SUPABASE_URL.trim();
    }
    if (key === 'VITE_SUPABASE_ANON_KEY' && typeof process.env.VITE_PUBLIC_SUPABASE_ANON_KEY === 'string') {
      return process.env.VITE_PUBLIC_SUPABASE_ANON_KEY.trim();
    }
  }
  return '';
}

export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = readEnv('VITE_SUPABASE_URL');
  const anonKey = readEnv('VITE_SUPABASE_ANON_KEY');
  if (!url || !anonKey) return null;
  if (!url.startsWith('https://') && !url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) {
    return null;
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function getConfiguredAuthCapabilities(): AuthCapabilities {
  const configured = isSupabaseConfigured();
  return {
    email_password_enabled: configured,
    google_oauth_enabled: configured && readEnv('VITE_ENABLE_GOOGLE_OAUTH') === 'true',
    phone_otp_enabled: configured && readEnv('VITE_ENABLE_PHONE_OTP') === 'true',
    mfa_required_for_admin: true,
    backend_configured: configured,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false, // callback handled explicitly on /auth/callback
      flowType: 'pkce',
    },
  });
  cachedConfigKey = key;
  return cachedClient;
}
