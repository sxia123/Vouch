import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseStatus {
  configured: boolean;
  urlPresent: boolean;
  keyPresent: boolean;
  mode: 'cloud' | 'local';
  message: string;
}

const PLACEHOLDER_PATTERNS = [
  'your-project-ref',
  'your-supabase-anon-key',
  'example.supabase.co',
];

function readEnv(key: string): string {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const raw = env?.[key];
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

function isRealValue(value: string): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((pattern) => lower.includes(pattern));
}

const supabaseUrl = readEnv('VITE_SUPABASE_URL');
const supabaseAnonKey = readEnv('VITE_SUPABASE_ANON_KEY');

const hasValidUrl =
  isRealValue(supabaseUrl) &&
  (supabaseUrl.startsWith('https://') || supabaseUrl.startsWith('http://'));
const hasValidKey = isRealValue(supabaseAnonKey);
const configured = hasValidUrl && hasValidKey;

let clientInstance: SupabaseClient | null = null;

if (configured) {
  try {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } catch {
    clientInstance = null;
  }
}

/**
 * Shared Supabase client instance.
 * Evaluates to `null` when env vars are missing/placeholders so the app
 * runs cleanly in Demo & Local mode without crashing.
 */
export const supabase: SupabaseClient | null = clientInstance;

/** Returns true only when valid Supabase URL and anon key are configured and initialized. */
export function isSupabaseConfigured(): boolean {
  return clientInstance !== null;
}

/** Diagnostic status helper for UI badges, onboarding, and setup checklists. */
export function getSupabaseStatus(): SupabaseStatus {
  if (clientInstance !== null) {
    return {
      configured: true,
      urlPresent: true,
      keyPresent: true,
      mode: 'cloud',
      message: 'Connected to Supabase cloud sync & Realtime.',
    };
  }

  if (!hasValidUrl && !hasValidKey) {
    return {
      configured: false,
      urlPresent: false,
      keyPresent: false,
      mode: 'local',
      message: 'Running in Local mode (set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY to sync).',
    };
  }

  const missing = !hasValidUrl ? 'VITE_SUPABASE_URL' : 'VITE_SUPABASE_ANON_KEY';
  return {
    configured: false,
    urlPresent: hasValidUrl,
    keyPresent: hasValidKey,
    mode: 'local',
    message: `Running in Local mode (missing valid ${missing}).`,
  };
}
