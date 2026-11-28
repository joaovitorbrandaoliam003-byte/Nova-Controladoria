import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthScreen() {
  const {
    provider,
    hasLocalUsers,
    configError,
    authUrlError,
    signIn,
    signUp,
    signInLocal,
    signUpLocal,
    resetPassword,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [useLocalFallback, setUseLocalFallback] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [pendingConfirmationCreds, setPendingConfirmationCreds] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authUrlError) {
      setError(authUrlError);
    }
  }, [authUrlError]);

  const effectiveLocalMode = provider === 'local' || useLocalFallback;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setInfoMessage('');
    setPendingConfirmationCreds(null);
  };

  const toggleLocalFallback = () => {
    const nextLocal = !useLocalFallback;
    setUseLocalFallback(nextLocal);
    setError('');
    setPendingConfirmationCreds(null);
    if (nextLocal && !hasLocalUsers) {
      setMode('register');
      setInfoMessage(
        'Ainda não existe nenhuma conta local neste servidor (contas do Supabase são separadas). Crie seu acesso local abaixo para entrar na hora.'
      );
    } else {
      setInfoMessage('');
    }
  };

  const handleContinueWithLocalFromConfirmation = async () => {
    if (!pendingConfirmationCreds) return;
    setError('');
    setSubmitting(true);
    try {
      await signUpLocal(
        pendingConfirmationCreds.name,
        pendingConfirmationCreds.email,
        pendingConfirmationCreds.password
      );
    } catch (err) {
      try {
        await signInLocal(
          pendingConfirmationCreds.email,
          pendingConfirmationCreds.password
        );
      } catch {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível criar o acesso local.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setPendingConfirmationCreds(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Informe um e-mail válido.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await resetPassword(trimmedEmail);
        setInfoMessage(
          'Se o e-mail estiver cadastrado no Supabase, enviamos as instruções de redefinição de senha.'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao solicitar redefinição.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      const trimmedName = name.trim();
      if (trimmedName.length < 2) {
        setError('Informe seu nome completo.');
        return;
      }
      if (password.length < 6) {
        setError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas digitadas não conferem.');
        return;
      }

      setSubmitting(true);
      try {
        if (effectiveLocalMode) {
          await signUpLocal(trimmedName, trimmedEmail, password);
        } else {
          const res = await signUp(trimmedName, trimmedEmail, password);
          if (res.needsEmailConfirmation) {
            setInfoMessage(
              res.message ||
                'Cadastro realizado. Confirme o link enviado ao seu e-mail para acessar.'
            );
            setPendingConfirmationCreds({
              name: trimmedName,
              email: trimmedEmail,
              password,
            });
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Não foi possível criar sua conta.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      if (effectiveLocalMode) {
        await signInLocal(trimmedEmail, password);
      } else {
        await signIn(trimmedEmail, password);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível autenticar sua conta.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titleText =
    mode === 'login'
      ? 'Acessar Controladoria'
      : mode === 'register'
      ? 'Criar Nova Conta'
      : 'Recuperar Senha';

  const subtitleText =
    mode === 'login'
      ? effectiveLocalMode
        ? 'Entre com sua conta local criada neste servidor (separada do Supabase).'
        : 'Entre com suas credenciais para gerenciar obras e custos.'
      : mode === 'register'
      ? effectiveLocalMode
        ? 'Cadastre um acesso local imediato neste servidor (sem confirmação por e-mail).'
        : 'Crie seu acesso para começar a controlar obras e custos.'
      : 'Informe seu e-mail cadastrado para receber o link de recuperação.';

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F6F7F9]">
      {/* Left Architectural Brand & Pillar Panel */}
      <aside className="lg:col-span-5 auth-blueprint-grid text-slate-100 px-6 py-5 lg:px-14 lg:py-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center font-mono text-xs font-bold tracking-tight text-white">
              BO
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              Balanço de Obra
            </span>
          </div>

          <h1 className="mt-4 lg:mt-12 text-xl sm:text-2xl lg:text-[34px] font-bold tracking-tight text-white leading-[1.2] lg:leading-[1.15] text-balance max-w-md">
            Controladoria financeira precisa para cada obra.
          </h1>
          <p className="hidden lg:block mt-4 text-[15px] text-slate-300 leading-relaxed max-w-md">
            Separe com clareza o teto contratual, o custo previsto e o valor gasto real para acompanhar margens e caixa sem distorções.
          </p>

          <dl className="hidden lg:block mt-10 divide-y divide-slate-800/90 border-y border-slate-800/90">
            <div className="py-4">
              <dt className="flex items-baseline gap-2.5 text-sm font-semibold text-white">
                <span className="font-mono text-xs text-blue-400 tabular-nums">01.</span>
                <span>Valor Global do Contrato</span>
              </dt>
              <dd className="mt-1 pl-7 text-xs text-slate-400 leading-relaxed">
                Teto fixo da obra com controle mensal de medições pagas e a receber.
              </dd>
            </div>
            <div className="py-4">
              <dt className="flex items-baseline gap-2.5 text-sm font-semibold text-white">
                <span className="font-mono text-xs text-blue-400 tabular-nums">02.</span>
                <span>Valor Previsto e Valor Gasto</span>
              </dt>
              <dd className="mt-1 pl-7 text-xs text-slate-400 leading-relaxed">
                Custos discriminados por natureza e fornecedor, subtraídos diretamente do contrato.
              </dd>
            </div>
            <div className="py-4">
              <dt className="flex items-baseline gap-2.5 text-sm font-semibold text-white">
                <span className="font-mono text-xs text-blue-400 tabular-nums">03.</span>
                <span>Apuração Real e Curva S</span>
              </dt>
              <dd className="mt-1 pl-7 text-xs text-slate-400 leading-relaxed">
                Indicadores de lucro ou prejuízo, radar de desvios e exportação em CSV ou PDF.
              </dd>
            </div>
          </dl>
        </div>

        <div className="hidden lg:flex mt-10 items-center gap-2.5 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>
            {!effectiveLocalMode
              ? 'Sessão autenticada com persistência segura em nuvem.'
              : 'Acesso protegido por autenticação de sessão criptografada.'}
          </span>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="lg:col-span-7 flex items-start lg:items-center justify-center px-4 py-6 sm:px-12 sm:py-10">
        <div className="w-full max-w-[440px] rounded-2xl surface-card p-6 sm:p-10 view-transition-enter">
          {mode !== 'reset' && (
            <div
              role="tablist"
              aria-label="Modo de acesso"
              className="mb-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`h-9 rounded-md text-xs font-semibold transition-all ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`h-9 rounded-md text-xs font-semibold transition-all ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Criar Conta
              </button>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                {titleText}
              </h2>
              {effectiveLocalMode && provider === 'supabase' && (
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                  Modo Local
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-slate-500">{subtitleText}</p>
          </div>

          <form key={`${mode}-${effectiveLocalMode ? 'local' : 'sb'}`} onSubmit={handleSubmit} className="mt-6 space-y-4 tab-panel-enter">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 space-y-2 leading-relaxed"
              >
                <p>{error}</p>
                {effectiveLocalMode && mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                      setInfoMessage(
                        'Crie uma conta local para este e-mail preenchendo seu nome e confirmando a senha.'
                      );
                    }}
                    className="inline-flex h-8 items-center rounded-md bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 transition-colors"
                  >
                    Criar conta local agora
                  </button>
                )}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-900 space-y-2.5 leading-relaxed"
              >
                <p>{infoMessage}</p>
                {pendingConfirmationCreds && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleContinueWithLocalFromConfirmation}
                    className="inline-flex h-8 items-center rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors"
                  >
                    Entrar agora em Modo Local com estes dados
                  </button>
                )}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nome completo
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome ou empresa"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                E-mail corporativo
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="controladoria@construtora.com.br"
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Senha
                  </label>
                  {mode === 'login' && !effectiveLocalMode && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Confirmar senha
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {submitting
                ? mode === 'register'
                  ? 'Criando conta...'
                  : 'Autenticando...'
                : mode === 'login'
                ? effectiveLocalMode
                  ? 'Entrar em Modo Local'
                  : 'Entrar no Sistema'
                : mode === 'register'
                ? effectiveLocalMode
                  ? 'Criar Conta Local e Entrar'
                  : 'Criar Conta'
                : 'Enviar Link de Recuperação'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Voltar para o login
              </button>
            )}
          </form>

          {provider === 'supabase' && mode !== 'reset' && (
            <div className="mt-5 border-t border-slate-100 pt-4 text-center">
              <button
                type="button"
                onClick={toggleLocalFallback}
                className="text-xs font-medium text-slate-600 hover:text-blue-700 hover:underline"
              >
                {useLocalFallback
                  ? 'Voltar para autenticador Supabase (nuvem)'
                  : 'Acesso rápido sem confirmação de e-mail (Modo Local)'}
              </button>
            </div>
          )}

          {configError && (
            <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-rose-700 leading-relaxed">
              Não foi possível obter a configuração de autenticação ({configError}).
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
