import type {
  AuthRuntimeConfig,
  AuthUser,
  CentroCusto,
  LancamentoPaymentStatus,
  LancamentoType,
  Obra,
  ObraStatus,
} from '../types/construction';

let tokenProvider: () => string | null = () => null;

export function setAuthTokenProvider(getter: () => string | null): void {
  tokenProvider = getter;
}

function buildHeaders(withJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (withJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const token = tokenProvider();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error) {
      throw new ApiRequestError(data.error, res.status, data.code);
    }
    let pathname = '';
    try {
      pathname = res.url ? new URL(res.url).pathname : '';
    } catch {
      pathname = '';
    }
    if (res.status === 404 && pathname) {
      throw new ApiRequestError(
        `Rota da API não encontrada no servidor (${pathname} — HTTP 404). Verifique se o servidor backend está em execução.`,
        res.status
      );
    }
    if (pathname) {
      throw new ApiRequestError(
        `Erro ao processar solicitação no servidor (${pathname} — HTTP ${res.status}).`,
        res.status
      );
    }
    throw new ApiRequestError(
      `Erro ao processar solicitação no servidor (HTTP ${res.status}).`,
      res.status
    );
  }
  return data as T;
}

export async function fetchAuthConfig(): Promise<AuthRuntimeConfig> {
  const res = await fetch('/api/auth/config', { cache: 'no-store' });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `O endpoint /api/auth/config retornou resposta não JSON (HTTP ${res.status}).`
    );
  }
  const data = await handleResponse<AuthRuntimeConfig>(res);
  if (data.provider !== 'supabase' && data.provider !== 'local') {
    throw new Error('Configuração de autenticação inválida recebida do servidor.');
  }
  return data;
}

export async function loginLocal(
  email: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse<{ token: string; user: AuthUser }>(res);
}

export async function registerLocal(
  name: string,
  email: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  return handleResponse<{ token: string; user: AuthUser }>(res);
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await fetch('/api/auth/me', {
    headers: buildHeaders(false),
    cache: 'no-store',
  });
  const data = await handleResponse<{ user: AuthUser }>(res);
  return data.user;
}

export interface ObrasStateResponse {
  obras: Obra[];
  schemaSetupRequired: boolean;
  setupMessage?: string;
}

export async function fetchObrasState(): Promise<ObrasStateResponse> {
  const res = await fetch('/api/obras', {
    headers: buildHeaders(false),
    cache: 'no-store',
  });
  const data = await handleResponse<{
    obras?: Obra[];
    schemaSetupRequired?: boolean;
    setupMessage?: string;
  }>(res);
  return {
    obras: (data.obras ?? []).map(obra => obra.id !== 'obra-17b2805f' ? obra : ({
      ...obra,
      lancamentos: obra.lancamentos.map(entry =>
        entry.costCategory?.trim() === 'Canteiro de Obras e Utilidades'
          ? { ...entry, costCategory: 'Despesas com Canteiro de Obras' }
          : entry
      ),
    })),
    schemaSetupRequired: Boolean(data.schemaSetupRequired),
    setupMessage: data.setupMessage,
  };
}

export async function fetchObras(): Promise<Obra[]> {
  const state = await fetchObrasState();
  if (state.schemaSetupRequired) {
    throw new ApiRequestError(
      state.setupMessage ||
        'Tabelas não encontradas no Supabase. Execute o script supabase/setup_completo.sql no SQL Editor do Supabase.',
      503,
      'SUPABASE_SCHEMA_MISSING'
    );
  }
  return state.obras;
}

export interface CreateObraPayload {
  code: string;
  name: string;
  scope?: string;
  client: string;
  location: string;
  manager: string;
  status: ObraStatus;
  registrationYear?: number;
  startDate: string;
  endDate: string;
  contractValue: number;
  contractMode?: 'fixed' | 'variable';
  modality?: 'fixed' | 'hh' | 'unit' | 'mixed';
  costCenters?: Array<Omit<CentroCusto, 'id'>>;
}

export async function createObra(payload: CreateObraPayload): Promise<Obra> {
  const res = await fetch('/api/obras', {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function updateObra(
  obraId: string,
  payload: Partial<Omit<Obra, 'id' | 'costCenters' | 'lancamentos'>>
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}`, {
    method: 'PATCH',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function deleteObra(obraId: string): Promise<void> {
  const res = await fetch(`/api/obras/${obraId}`, {
    method: 'DELETE',
    headers: buildHeaders(false),
  });
  await handleResponse<{ ok: boolean }>(res);
}

export async function createCostCenter(
  obraId: string,
  payload: Omit<CentroCusto, 'id'>
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/cost-centers`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function updateCostCenter(
  obraId: string,
  ccId: string,
  payload: Partial<Omit<CentroCusto, 'id'>>
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/cost-centers/${ccId}`, {
    method: 'PATCH',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function deleteCostCenter(
  obraId: string,
  ccId: string
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/cost-centers/${ccId}`, {
    method: 'DELETE',
    headers: buildHeaders(false),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export interface CreateEntryPayload {
  type: LancamentoType;
  costCenterId: string | null;
  costCategory?: string;
  date: string;
  description: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  supplierOrClient: string;
  documentNumber: string;
  amount: number;
  receivedAmount?: number;
  competenceDate?: string | null;
  dueDate?: string | null;
  settlementDate?: string | null;
  expectedNetAmount?: number | null;
  status: LancamentoPaymentStatus;
  reserveBreakdown?: import('../types/construction').EncargoReserve;
}

export async function createEntry(
  obraId: string,
  payload: CreateEntryPayload
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/entries`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function updateEntry(
  obraId: string,
  entryId: string,
  payload: Partial<CreateEntryPayload>
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/entries/${entryId}`, {
    method: 'PATCH',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

export async function deleteEntry(
  obraId: string,
  entryId: string
): Promise<Obra> {
  const res = await fetch(`/api/obras/${obraId}/entries/${entryId}`, {
    method: 'DELETE',
    headers: buildHeaders(false),
  });
  const data = await handleResponse<{ obra: Obra }>(res);
  return data.obra;
}

