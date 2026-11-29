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

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeSupabaseUrl(rawUrl: string): string {
  let trimmed = stripWrappingQuotes(rawUrl)
    .replace(/\s+/g, '')
    .replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^(?:eyJ|sb_)/i.test(trimmed)) return '';

  trimmed = trimmed.replace(/^(https?)\/\/*/i, '$1://').replace(/^(https?:)\/([^/])/i, '$1//$2');

  if (!/^https?:\/\//i.test(trimmed)) {
    if (/^[a-z0-9]{15,30}$/i.test(trimmed)) {
      trimmed = `https://${trimmed}.supabase.co`;
    } else if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    } else {
      return '';
    }
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
      return '';
    }
    const cleanedPath = parsed.pathname.replace(
      /\/(?:rest|auth|storage|functions|realtime|graphql)\/v1(?:\/.*)?$/i,
      ''
    );
    return `${parsed.origin}${cleanedPath}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getSupabaseClient(
  supabaseUrl?: string,
  supabaseAnonKey?: string
): SupabaseClient | null {
  const url = normalizeSupabaseUrl(supabaseUrl || import.meta.env.VITE_SUPABASE_URL || '');
  const anonKey = stripWrappingQuotes(
    supabaseAnonKey ||
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      ''
  );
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
