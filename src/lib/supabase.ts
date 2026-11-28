import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Memory-only storage adapter so Supabase auth tokens stay in JS memory (never localStorage/sessionStorage)
const memoryStore = new Map<string, string>();

const memoryStorage = {
  getItem: (key: string): string | null => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string): void => {
    memoryStore.set(key, value);
  },
  removeItem: (key: string): void => {
    memoryStore.delete(key);
  },
};

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanedPath = parsed.pathname.replace(
      /\/(?:rest|auth|storage|functions|realtime|graphql)\/v1(?:\/.*)?$/i,
      ''
    );
    return `${parsed.origin}${cleanedPath}`.replace(/\/+$/, '');
  } catch {
    return trimmed;
  }
}

export function getSupabaseClient(
  supabaseUrl?: string,
  supabaseAnonKey?: string
): SupabaseClient | null {
  const url = normalizeSupabaseUrl(supabaseUrl || import.meta.env.VITE_SUPABASE_URL || '');
  const anonKey = (supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;

  const cacheSignature = `${url}::${anonKey}`;
  if (cachedClient && cachedKey === cacheSignature) {
    return cachedClient;
  }

  cachedKey = cacheSignature;
  cachedClient = createClient(url, anonKey, {
    auth: {
      storage: memoryStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
