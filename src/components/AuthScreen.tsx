import React, { useEffect, useState } from 'react';
import { ArrowRight, AlertTriangle, Eye, EyeOff, Lock, Mail, RefreshCw, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthScreen() {
  const {
    provider,

    missingEnv,
    configError,
    authUrlError,
    retryConfig,
    signIn,
    signUp,
    resendConfirmation,
    resetPassword,
  } = useAuth();
  const [retryingConfig, setRetryingConfig] = useState(false);
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authUrlError) {
      setError(authUrlError);
    }
  }, [authUrlError]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setShowPassword(false);
    setError('');
    setInfoMessage('');
    setPendingConfirmationEmail(null);
  };

  const handleResendConfirmation = async (targetEmail?: string) => {
    const trimmedEmail = (targetEmail ?? email).trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Informe um e-mail válido para reenviar a confirmação.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await resendConfirmation(trimmedEmail);
      setInfoMessage(
        'Novo link de confirmação enviado! Verifique sua caixa de entrada ou spam.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível reenviar o e-mail de confirmação.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setPendingConfirmationEmail(null);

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
          'Se o e-mail estiver cadastrado, enviamos as instruções de redefinição de senha.'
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
        const res = await signUp(trimmedName, trimmedEmail, password);
        if (res.needsEmailConfirmation) {
          setPendingConfirmationEmail(trimmedEmail);
          setInfoMessage(
            res.message ||
              'Acesso criado. Confirme o link enviado ao seu e-mail para entrar.'
          );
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
      await signIn(trimmedEmail, password);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível autenticar sua conta.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isSupabaseReady = provider === 'supabase' && !configError;

  const missingVarNames = [
    ...(missingEnv?.url !== false ? ['SUPABASE_URL'] : []),
    ...(missingEnv?.key !== false ? ['SUPABASE_ANON_KEY'] : []),
  ];

  const handleRetryConfig = async () => {
    setRetryingConfig(true);
    try {
      await retryConfig();
    } finally {
      setRetryingConfig(false);
    }
  };

  const isUnconfirmedEmailError =
    provider === 'supabase' && error.toLowerCase().includes('ainda não foi confirmado');

  const isInvalidCredentialsError =
    provider === 'supabase' && error.toLowerCase().includes('e-mail ou senha inválidos');

  const titleText = mode === 'login' ? 'Boas-vindas' : mode === 'register' ? 'Criar conta' : 'Recuperar senha';
  const subtitleText = mode === 'login' ? 'Entre para acessar a Controladoria Projetele.' : mode === 'register' ? 'Preencha seus dados para acessar a Controladoria.' : 'Informe seu e-mail para receber o link de recuperação.';
  const levels = [0,1,2,3,4];
  return (
    <div className="grid grid-rows-[auto_1fr] lg:grid-rows-1 min-h-screen bg-white text-slate-950 lg:grid-cols-2" style={{minHeight:'100dvh'}}>
      <aside className="relative isolate flex flex-col overflow-hidden text-white" style={{background:'radial-gradient(ellipse at 75% 85%, #124e86, transparent 63%), linear-gradient(145deg,#081931,#0c2b55)'}}>
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.06]" style={{backgroundImage:'linear-gradient(#afdfff 1px,transparent 1px),linear-gradient(90deg,#afdfff 1px,transparent 1px)',backgroundSize:'44px 44px'}}/>
        <div className="relative flex items-center gap-3 px-6 py-6 lg:px-[10%] lg:pt-12">
          <svg aria-hidden="true" width="44" height="46" viewBox="0 0 44 46" fill="none">
            <path d="M3 12L22 1l19 11v11L22 12 3 23Z" fill="#60ddff"/>
            <path d="M3 27l9-5v18l-9 5zm13-7 6-3.5 16 9L16 38V28l6-3.5-6-3.4Z" fill="white"/>
          </svg>
          <div><div className="font-display text-xl font-bold tracking-[.1em] leading-tight">PROJETELE</div><div className="mt-1 text-[10px] font-medium tracking-[.36em] text-blue-100">ENGENHARIA</div></div>
        </div>
        <div className="relative hidden lg:block px-[10%] mt-[6vh]">
          <h1 className="font-display font-bold tracking-[-.045em]" style={{fontSize:'clamp(42px,4.15vw,82px)',lineHeight:1.07}}>Controladoria<br/><span style={{color:'#78dcff'}}>de obras</span></h1>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-blue-100">Acompanhe contratos, medições e custos de cada obra em um só lugar.</p>
        </div>
        <svg aria-hidden="true" className="relative mt-auto hidden w-full lg:block" viewBox="0 0 760 448" style={{maxHeight:'55vh'}} fill="none" stroke="#82d6ff" strokeWidth="1">
          <defs>
            <linearGradient id="glassCP" x2="0" y2="1"><stop stopColor="#308cc3"/><stop offset="1" stopColor="#103d70"/></linearGradient>
            <pattern id="windowsCP" width="14" height="38" patternUnits="userSpaceOnUse"><rect width="14" height="38" fill="url(#glassCP)" stroke="#78cfff" strokeWidth=".65"/><path d="M3 0v38M0 29h14" opacity=".52"/></pattern>
            <g id="craneCP"><path d="M0 0h27v304H0z"/>{Array.from({length:11},(_,i)=><path key={i} transform={'translate(0 '+i*27+')'} d="M0 0h27L0 27h27L0 0" />)}</g>
          </defs>
          <g opacity=".38" strokeDasharray="6 6"><path d="M-10 236L650 490M-40 411L740 111M100 480L780 218M20 181L720 450M130 75v390M405 80v390M618 105v360"/></g>
          <g transform="translate(552 90)" stroke="#83ceff" opacity=".85">
            <use href="#craneCP"/><path d="M-330 0H149V-15H-330zM-305 -15L13 -74l119 59M-149 -15L13 -74L75 -15M0 -15L13 -74l14 59M-22 0v26h22M-22 16h22M-11 0v16"/>
            {Array.from({length:23},(_,i)=><path key={i} transform={'translate('+(-330+i*20)+' 0)'} d="M0 0l10 -15L20 0"/>)}
            <path d="M98 2h43v33H98zM-253 0v69l5 7 5-7V0M-248 76v8q7 7 8-2" fill="#134574"/>
          </g>
          <g transform="translate(342 446)">
            {levels.map(i=><g key={i} transform={'translate(0 '+(-i*45)+')'}>
              <path d="M-224 -86L50 -191L274 -105L0 0Z" fill="#113b68"/>
              {Array.from({length:6},(_,j)=><path key={j} transform={'translate('+(j*54.8)+' '+(-21*j)+')'} d="M0 0l-224 -86M0 0v-45M-4 -2v-45M-224 -86v-45" />)}
              {levels.map(j=><path key={j} transform={'translate('+(-56*j)+' '+(-21.5*j)+')'} d="M0 0L274 -105M0 0v-45M274 -105v-45"/>)}
              <path d="M-224 -86L0 0L274 -105v5L0 5L-224 -81Z" fill="#63b9ee"/>
              {i<4 && <rect transform="skewY(21)" x="-224" y="-44" width="224" height="42" fill="url(#windowsCP)"/>}
              {i<3 && <rect transform="skewY(-21)" y="-44" width="274" height="42" fill="url(#windowsCP)" opacity=".65"/>}
            </g>)}
            <path d="M-224 -311L50 -416L274 -330L0 -225Z" strokeWidth="2"/>
            {levels.map(j=><path key={j} transform={'translate('+(-56*j)+' '+(-21.5*j)+')'} d="M0 -225L274 -330"/>)}
            <path d="M-248 -95v-225m-7 0h15m-15 225h15M22 5l274 -105m-278 98 8 14m266 -119 8 14" stroke="#aff3ff"/>
          </g>
        </svg>
      </aside>
      <main className="flex items-center justify-center px-6 py-10 sm:px-12">
        <div className="w-full max-w-[412px]">
          <h2 className="font-display text-[34px] leading-tight font-bold tracking-tight text-slate-950">{titleText}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-500">{subtitleText}</p>
          {!isSupabaseReady && (
            <div
              role="alert"
              data-testid="supabase-missing-env-alert"
              className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-2.5 leading-relaxed"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  {configError ? (
                    <>
                      <p className="font-semibold text-amber-950">
                        Configuração do Supabase inválida ou inacessível
                      </p>
                      <p className="text-amber-900">{configError}</p>
                      <p className="text-amber-800">
                        Verifique se <span className="font-mono font-semibold">SUPABASE_URL</span> começa com{' '}
                        <span className="font-mono font-semibold">https://</span> (sem espaços) e se{' '}
                        <span className="font-mono font-semibold">SUPABASE_ANON_KEY</span> está correta, depois faça Redeploy.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-amber-950">
                        Autenticador Supabase não configurado neste servidor
                      </p>
                      <p className="text-amber-900">
                        Este ambiente não recebeu{' '}
                        <span className="font-mono font-semibold">
                          {missingVarNames.join(' e ')}
                        </span>
                        . O acesso por conta local está desativado para garantir autenticação exclusiva pelo Supabase.
                      </p>
                      <p className="text-amber-800">
                        Adicione as variáveis nos <strong>Secrets do AI Studio</strong> (ou em{' '}
                        <strong>Environment Variables</strong> na Vercel, seguido de Redeploy) e tente novamente.
                      </p>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={retryingConfig}
                onClick={() => void handleRetryConfig()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${retryingConfig ? 'animate-spin' : ''}`} />
                {retryingConfig ? 'Verificando...' : 'Verificar configuração novamente'}
              </button>
            </div>
          )}

          <form key={mode} onSubmit={handleSubmit} className="mt-9 space-y-6 tab-panel-enter">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 space-y-2 leading-relaxed"
              >
                <p>{error}</p>
                {isUnconfirmedEmailError && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleResendConfirmation()}
                    className="inline-flex h-8 items-center rounded-md bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60 transition-colors"
                  >
                    Reenviar e-mail de confirmação
                  </button>
                )}
                {isInvalidCredentialsError && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="inline-flex h-8 items-center rounded-md bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 transition-colors"
                    >
                      Criar conta neste projeto
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="inline-flex h-8 items-center rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-900 hover:bg-rose-100 transition-colors"
                    >
                      Redefinir senha
                    </button>
                  </div>
                )}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-900 space-y-2.5 leading-relaxed"
              >
                <p>{infoMessage}</p>
                {pendingConfirmationEmail && provider === 'supabase' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleResendConfirmation(pendingConfirmationEmail)}
                      className="inline-flex h-8 items-center rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors"
                    >
                      Reenviar e-mail
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex h-8 items-center rounded-md border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
                    >
                      Já confirmei, ir para Entrar
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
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
                    className="h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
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
                  placeholder="nome@empresa.com.br"
                  className="h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    Senha
                  </label>
                  {mode === 'login' && provider === 'supabase' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-sm font-medium text-blue-700 hover:underline"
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
                    placeholder={mode === 'login' ? 'Digite sua senha' : 'Mínimo de 6 caracteres'}
                    className="h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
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
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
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
                    className="h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !isSupabaseReady}
              className="flex h-[52px] w-full items-center justify-center gap-3 rounded-xl bg-blue-700 shadow-lg shadow-blue-700/15 px-4 text-base font-semibold text-white hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {submitting
                ? mode === 'register'
                  ? 'Criando conta...'
                  : 'Autenticando...'
                : mode === 'login'
                ? 'Entrar'
                : mode === 'register'
                ? 'Criar conta'
                : 'Enviar link de recuperação'}
              {!submitting && <ArrowRight size={19} aria-hidden="true"/>}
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
          {mode !== 'reset' && <p className="mt-7 text-center text-sm text-slate-600">
            {mode === 'login' ? 'Ainda não tem conta? ' : 'Já tem uma conta? '}
            <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={()=>switchMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Criar conta' : 'Entrar'}</button>
          </p>}
          {isSupabaseReady && <div className="mt-10 flex items-center justify-center gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500"><ShieldCheck size={16} aria-hidden="true"/> Acesso à Controladoria Projetele</div>}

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
