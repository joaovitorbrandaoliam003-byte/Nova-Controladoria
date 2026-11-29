import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { AuthProviderType, AuthRuntimeConfig, AuthUser } from '../types/construction';
import { getSupabaseClient } from '../lib/supabase';
import {
  fetchAuthConfig,
  setAuthTokenProvider,
} from '../services/api';

interface SignUpResult {
  needsEmailConfirmation: boolean;
  message?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  provider: AuthProviderType;
  supabaseHost: string | null;
  hasLocalUsers: boolean;
  missingEnv: { url: boolean; key: boolean } | null;
  configError: string | null;
  authUrlError: string | null;
  initializing: boolean;
  retryConfig: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<SignUpResult>;
  resendConfirmation: (email: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSupabaseUser(sbUser: User): AuthUser {
  const metaName =
    typeof sbUser.user_metadata?.full_name === 'string'
      ? sbUser.user_metadata.full_name
      : typeof sbUser.user_metadata?.name === 'string'
      ? sbUser.user_metadata.name
      : '';
  return {
    id: sbUser.id,
    email: sbUser.email ?? '',
    name: metaName.trim() || sbUser.email?.split('@')[0] || 'Usuário',
    provider: 'supabase',
  };
}

function translateSupabaseAuthError(message: string, supabaseHost?: string | null): string {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials')) {
    const hostInfo = supabaseHost ? ` (${supabaseHost})` : '';
    return `E-mail ou senha inválidos no projeto Supabase${hostInfo}. Confira se o usuário foi criado nesse mesmo projeto em Authentication → Users com senha definida e e-mail confirmado.`;
  }
  if (normalized.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada (ou spam) e clique no link de confirmação enviado pelo Supabase.';
  }
  if (normalized.includes('user already registered')) {
    return 'Este e-mail já está cadastrado no Supabase. Tente entrar ou recuperar sua senha.';
  }
  if (normalized.includes('password should be at least')) {
    return 'A senha deve conter no mínimo 6 caracteres.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  return message;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [config, setConfig] = useState<AuthRuntimeConfig>({ provider: 'local', hasLocalUsers: false });
  const [configError, setConfigError] = useState<string | null>(null);
  const [authUrlError, setAuthUrlError] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const subscriptionRef = useRef<{ unsubscribe: () => void } | null>(null);
  const configRef = useRef<AuthRuntimeConfig>(config);
  const configLoadedRef = useRef(false);
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    tokenRef.current = token;
    setAuthTokenProvider(() => tokenRef.current);
  }, [token]);

  const attachSupabaseClient = useCallback(
    async (url?: string, anonKey?: string): Promise<SupabaseClient | null> => {
      const client = getSupabaseClient(url, anonKey);
      if (!client) return null;

      const isNewClient = supabaseRef.current !== client;
      supabaseRef.current = client;

      if (isNewClient || !subscriptionRef.current) {
        subscriptionRef.current?.unsubscribe();
        const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
          if (!mountedRef.current) return;
          if (session?.user) {
            const mapped = mapSupabaseUser(session.user);
            tokenRef.current = session.access_token;
            userRef.current = mapped;
            setToken(session.access_token);
            setUser(mapped);
          } else if (userRef.current?.provider !== 'local') {
            tokenRef.current = null;
            userRef.current = null;
            setToken(null);
            setUser(null);
          }
        });
        subscriptionRef.current = listener.subscription;
      }

      try {
        const { data } = await client.auth.getSession();
        if (mountedRef.current && data.session?.user) {
          const mapped = mapSupabaseUser(data.session.user);
          tokenRef.current = data.session.access_token;
          userRef.current = mapped;
          setToken(data.session.access_token);
          setUser(mapped);
        }
      } catch {
        // Ignore transient getSession errors so client remains usable for sign-in
      }

      return client;
    },
    []
  );

  const syncRuntimeConfig = useCallback(async (): Promise<AuthRuntimeConfig> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const runtimeConfig = await fetchAuthConfig();
        if (!mountedRef.current) return runtimeConfig;
        configLoadedRef.current = true;
        configRef.current = runtimeConfig;
        setConfig(runtimeConfig);
        setConfigError(null);

        if (runtimeConfig.provider === 'supabase') {
          const client = await attachSupabaseClient(
            runtimeConfig.supabaseUrl,
            runtimeConfig.supabaseAnonKey
          );
          if (!client) {
            throw new Error(
              'A variável SUPABASE_URL está inválida ou ausente. Informe a URL completa iniciando com https:// (ex.: https://cxwxoktifjxpvkizlxqc.supabase.co).'
            );
          }
        }
        return runtimeConfig;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
    }

    const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
    const envKey = (
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      ''
    ).trim();
    if (envUrl && envKey) {
      const fallbackConfig: AuthRuntimeConfig = {
        provider: 'supabase',
        supabaseUrl: envUrl,
        supabaseAnonKey: envKey,
      };
      const client = await attachSupabaseClient(envUrl, envKey);
      if (client) {
        if (mountedRef.current) {
          configLoadedRef.current = true;
          configRef.current = fallbackConfig;
          setConfig(fallbackConfig);
          setConfigError(null);
        }
        return fallbackConfig;
      }
    }

    const rawErrMsg =
      lastErr instanceof Error ? lastErr.message : 'Falha ao obter configuração de autenticação.';
    const errMsg = rawErrMsg.toLowerCase().includes('invalidsupabaseurl') ||
      rawErrMsg.toLowerCase().includes('invalid supabaseurl')
      ? 'A variável SUPABASE_URL está sem "https://" ou inválida. Use https://cxwxoktifjxpvkizlxqc.supabase.co.'
      : rawErrMsg;
    if (mountedRef.current) {
      setConfigError(errMsg);
    }
    throw new Error(errMsg);
  }, [attachSupabaseClient]);

  useEffect(() => {
    mountedRef.current = true;
    setAuthTokenProvider(() => tokenRef.current);

    if (window.location.hash && window.location.hash.includes('error')) {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const errDesc = params.get('error_description') || params.get('error');
      if (errDesc) {
        setAuthUrlError(
          translateSupabaseAuthError(errDesc.replace(/\+/g, ' '))
        );
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`
        );
      }
    }

    async function bootstrap() {
      try {
        await syncRuntimeConfig();
      } catch {
        // Error recorded in configError state
      } finally {
        if (mountedRef.current) {
          setInitializing(false);
        }
      }
    }

    void bootstrap();
    return () => {
      mountedRef.current = false;
      subscriptionRef.current?.unsubscribe();
      subscriptionRef.current = null;
    };
  }, [syncRuntimeConfig]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      let activeConfig = configRef.current;
      let client = supabaseRef.current;

      if (!configLoadedRef.current || activeConfig.provider !== 'supabase' || !client) {
        activeConfig = await syncRuntimeConfig();
        client = supabaseRef.current;
      }

      if (activeConfig.provider === 'supabase' && client) {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          let host: string | null = null;
          try {
            host = activeConfig.supabaseUrl ? new URL(activeConfig.supabaseUrl).host : null;
          } catch {
            host = activeConfig.supabaseUrl ?? null;
          }
          throw new Error(translateSupabaseAuthError(error.message, host));
        }
        if (data.session?.user) {
          tokenRef.current = data.session.access_token;
          setToken(data.session.access_token);
          setUser(mapSupabaseUser(data.session.user));
        }
        return;
      }

      throw new Error(
        'Autenticador Supabase não configurado neste servidor. Configure SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis de ambiente e recarregue.'
      );
    },
    [syncRuntimeConfig]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string): Promise<SignUpResult> => {
      let activeConfig = configRef.current;
      let client = supabaseRef.current;

      if (!configLoadedRef.current || activeConfig.provider !== 'supabase' || !client) {
        activeConfig = await syncRuntimeConfig();
        client = supabaseRef.current;
      }

      if (activeConfig.provider === 'supabase' && client) {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) {
          let host: string | null = null;
          try {
            host = activeConfig.supabaseUrl ? new URL(activeConfig.supabaseUrl).host : null;
          } catch {
            host = activeConfig.supabaseUrl ?? null;
          }
          throw new Error(translateSupabaseAuthError(error.message, host));
        }
        if (data.session?.user) {
          tokenRef.current = data.session.access_token;
          setToken(data.session.access_token);
          setUser(mapSupabaseUser(data.session.user));
          return { needsEmailConfirmation: false };
        }
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          throw new Error(
            'Este e-mail já está cadastrado no Supabase. Entre com sua senha ou clique em "Esqueci minha senha".'
          );
        }
        return {
          needsEmailConfirmation: true,
          message:
            'Acesso criado no autenticador do Supabase. Confirme o link enviado ao seu e-mail para entrar.',
        };
      }

      throw new Error(
        'Autenticador Supabase não configurado neste servidor. Configure SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis de ambiente para criar contas no Supabase.'
      );
    },
    [syncRuntimeConfig]
  );

  const resendConfirmation = useCallback(
    async (email: string) => {
      let activeConfig = configRef.current;
      let client = supabaseRef.current;

      if (!configLoadedRef.current || activeConfig.provider !== 'supabase' || !client) {
        activeConfig = await syncRuntimeConfig();
        client = supabaseRef.current;
      }

      if (activeConfig.provider !== 'supabase' || !client) {
        throw new Error('O reenvio de confirmação requer o autenticador Supabase ativo.');
      }

      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) {
        let host: string | null = null;
        try {
          host = activeConfig.supabaseUrl ? new URL(activeConfig.supabaseUrl).host : null;
        } catch {
          host = activeConfig.supabaseUrl ?? null;
        }
        throw new Error(translateSupabaseAuthError(error.message, host));
      }
    },
    [syncRuntimeConfig]
  );

  const resetPassword = useCallback(
    async (email: string) => {
      let activeConfig = configRef.current;
      let client = supabaseRef.current;

      if (!configLoadedRef.current || activeConfig.provider !== 'supabase' || !client) {
        activeConfig = await syncRuntimeConfig();
        client = supabaseRef.current;
      }

      if (activeConfig.provider !== 'supabase' || !client) {
        throw new Error(
          'A recuperação por e-mail requer o autenticador do Supabase ativo nas variáveis de ambiente.'
        );
      }
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) {
        let host: string | null = null;
        try {
          host = activeConfig.supabaseUrl ? new URL(activeConfig.supabaseUrl).host : null;
        } catch {
          host = activeConfig.supabaseUrl ?? null;
        }
        throw new Error(translateSupabaseAuthError(error.message, host));
      }
    },
    [syncRuntimeConfig]
  );

  const signOut = useCallback(async () => {
    const wasSupabase = userRef.current?.provider === 'supabase';
    tokenRef.current = null;
    userRef.current = null;
    setToken(null);
    setUser(null);
    if (wasSupabase && supabaseRef.current) {
      await supabaseRef.current.auth.signOut().catch(() => undefined);
    }
  }, []);

  const supabaseHost = useMemo(() => {
    if (config.provider !== 'supabase' || !config.supabaseUrl) return null;
    try {
      return new URL(config.supabaseUrl).host;
    } catch {
      return config.supabaseUrl;
    }
  }, [config.provider, config.supabaseUrl]);

  const retryConfig = useCallback(async () => {
    try {
      await syncRuntimeConfig();
    } catch {
      // Error recorded in configError state
    }
  }, [syncRuntimeConfig]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      provider: config.provider,
      supabaseHost,
      hasLocalUsers: Boolean(config.hasLocalUsers),
      missingEnv: config.missingEnv ?? null,
      configError,
      authUrlError,
      initializing,
      retryConfig,
      signIn,
      signUp,
      resendConfirmation,
      resetPassword,
      signOut,
    }),
    [
      user,
      config.provider,
      supabaseHost,
      config.hasLocalUsers,
      config.missingEnv,
      configError,
      authUrlError,
      initializing,
      retryConfig,
      signIn,
      signUp,
      resendConfirmation,
      resetPassword,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider');
  }
  return ctx;
}
