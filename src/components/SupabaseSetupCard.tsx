import React, { useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Database, RefreshCw } from 'lucide-react';
import setupSql from '../../supabase/setup_completo.sql?raw';

interface SupabaseSetupCardProps {
  message: string;
  supabaseHost?: string | null;
  checking: boolean;
  onRetry: () => void;
  onUseLocalStorage?: () => void;
  onSignOut: () => void;
}

export const SupabaseSetupCard: React.FC<SupabaseSetupCardProps> = ({
  message,
  supabaseHost,
  checking,
  onRetry,
  onUseLocalStorage,
  onSignOut,
}) => {
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [showSql, setShowSql] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleCopySql = async () => {
    setCopyFeedback('');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(setupSql);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 3000);
        return;
      }
      throw new Error('Clipboard API unavailable');
    } catch {
      try {
        const temp = document.createElement('textarea');
        temp.value = setupSql;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(temp);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 3000);
          return;
        }
      } catch {
        // Fall back to expanding and selecting the SQL field
      }
      setShowSql(true);
      setCopyFeedback(
        'Não foi possível copiar automaticamente neste navegador. Use Ctrl+C no campo de SQL abaixo.'
      );
      window.setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.select();
      }, 60);
    }
  };

  const projectRef =
    supabaseHost && supabaseHost.endsWith('.supabase.co')
      ? supabaseHost.split('.')[0]
      : null;
  const sqlEditorUrl = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}/sql/new`
    : 'https://supabase.com/dashboard';

  return (
    <section
      aria-label="Configuração inicial do banco de dados Supabase"
      className="max-w-3xl mx-auto rounded-xl surface-card p-6 sm:p-8"
    >
      <div className="flex items-start gap-4">
        <div className="h-11 w-11 rounded-xl bg-blue-50 border border-blue-200/80 flex items-center justify-center shrink-0">
          <Database className="h-5 w-5 text-blue-700" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-blue-700">
            Configuração única do banco de dados
            {supabaseHost ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono text-slate-700">{supabaseHost}</span>
              </>
            ) : null}
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">
            Crie as tabelas da controladoria no Supabase
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Seu login foi autenticado normalmente, mas o projeto Supabase conectado
            {projectRef ? (
              <>
                {' '}
                (<strong className="font-mono text-slate-900">{projectRef}</strong>)
              </>
            ) : null}{' '}
            ainda não possui as tabelas ou permissões completas de obras, centros de custo e lançamentos.
          </p>
          <p className="mt-3 text-xs text-amber-900 bg-amber-50/80 border border-amber-200 rounded-lg px-3.5 py-2.5">
            {message}
          </p>
        </div>
      </div>

      <ol className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-700">
        <li>
          <span className="font-semibold text-slate-900">01.</span> Clique em{' '}
          <span className="font-medium text-slate-900">Copiar Script SQL</span> para copiar todo o
          script idempotente (<code className="font-mono text-xs text-slate-800">supabase/setup_completo.sql</code>).
        </li>
        <li>
          <span className="font-semibold text-slate-900">02.</span> Abra o{' '}
          <a
            href={sqlEditorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-700 underline hover:text-blue-800"
          >
            SQL Editor do projeto {projectRef ?? 'Supabase'}
          </a>
          , cole o conteúdo em <span className="font-medium text-slate-900">New query</span> e clique em{' '}
          <span className="font-medium text-slate-900">Run</span>.
        </li>
        <li>
          <span className="font-semibold text-slate-900">03.</span> Volte para esta tela e clique em{' '}
          <span className="font-medium text-slate-900">Verificar e Carregar Sistema</span>.
        </li>
      </ol>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleCopySql}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              SQL Copiado
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copiar Script SQL
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onRetry}
          disabled={checking}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Verificar e Carregar Sistema
        </button>

        {onUseLocalStorage && (
          <button
            type="button"
            onClick={onUseLocalStorage}
            disabled={checking}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            Usar Armazenamento Local Agora
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowSql((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          {showSql ? (
            <>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
              Ocultar SQL
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
              Ver Script SQL
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-800 underline whitespace-nowrap shrink-0"
        >
          Sair da conta
        </button>
      </div>

      {copyFeedback && (
        <p className="mt-3 text-xs text-slate-600" role="status">
          {copyFeedback}
        </p>
      )}

      {showSql && (
        <div className="mt-5 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="supabase-setup-sql" className="text-xs font-medium text-slate-700">
              Conteúdo de supabase/setup_completo.sql
            </label>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {setupSql.split('\n').length} linhas
            </span>
          </div>
          <textarea
            id="supabase-setup-sql"
            ref={textareaRef}
            readOnly
            value={setupSql}
            onFocus={(e) => e.currentTarget.select()}
            rows={14}
            className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3.5 font-mono text-xs text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      )}
    </section>
  );
};
