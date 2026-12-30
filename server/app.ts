import {validReserveBreakdown} from '../src/utils/encargoReserve.js';
import express, { type NextFunction, type Request, type Response } from 'express';
import { resolveReceiptSettlement } from '../src/utils/receiptSettlement.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthUser,
  CentroCusto,
  Lancamento,
  LancamentoPaymentStatus,
  LancamentoType,
  Obra,
  ObraStatus,
} from '../src/types/construction';

function resolveDataDir(): string {
  const customDir = process.env.DATA_DIR?.trim();
  if (customDir) return customDir;
  return path.join(os.tmpdir(), 'balanco-de-obra-data');
}

const DATA_DIR = resolveDataDir();
const DB_PATH = path.resolve(DATA_DIR, 'controller_db.json');

// Session signing secret: read from environment with ephemeral in-memory random fallback
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const CURRENT_SEED_VERSION = 4;

interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

interface StoredObra extends Obra {
  userId?: string;
}

interface DbSchema {
  seedVersion?: number;
  obras: StoredObra[];
  users?: StoredUser[];
}

function toPublicObra(obra: StoredObra): Obra {
  const { userId: _omitUserId, ...publicObra } = obra;
  return publicObra;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  authToken?: string;
}

function normalizeSupabaseUrl(rawUrl: string): string {
  let trimmed = stripWrappingQuotes(rawUrl)
    .replace(/\s+/g, '')
    .replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^(?:eyJ|sb_)/i.test(trimmed)) return '';

  // Fix common protocol typos (e.g. "https//..." or "https:/...")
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
    const base = `${parsed.origin}${cleanedPath}`.replace(/\/+$/, '');
    return base;
  } catch {
    return '';
  }
}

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

function readFirstEnv(names: string[]): string {
  for (const name of names) {
    const val = stripWrappingQuotes(process.env[name] || '');
    if (val) return val;
  }
  return '';
}

function getSupabaseEnvStatus(): {
  url: string;
  anonKey: string;
  hasUrl: boolean;
  hasKey: boolean;
} {
  const rawUrl = readFirstEnv([
    'SUPABASE_URL',
    'VITE_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'PUBLIC_SUPABASE_URL',
  ]);
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = readFirstEnv([
    'SUPABASE_ANON_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
    'SUPABASE_PUBLISHABLE_DEFAULT_KEY',
    'SUPABASE_KEY',
  ]);
  return {
    url,
    anonKey,
    hasUrl: Boolean(url),
    hasKey: Boolean(anonKey),
  };
}

function getSupabaseServerConfig(): { url: string; anonKey: string } | null {
  const status = getSupabaseEnvStatus();
  if (!status.hasUrl || !status.hasKey) return null;
  return { url: status.url, anonKey: status.anonKey };
}

let memoryFallbackDb: DbSchema | null = null;

function createInitialDb(): DbSchema {
  return {
    seedVersion: CURRENT_SEED_VERSION,
    obras: [],
    users: [],
  };
}

function saveDb(db: DbSchema): void {
  memoryFallbackDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.${process.pid}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.error('[DB] Failed to persist controller_db.json, keeping in-memory state:', err);
  }
}

function ensureDb(): DbSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      const initial = memoryFallbackDb ?? createInitialDb();
      saveDb(initial);
      return initial;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DbSchema;
    if (!Array.isArray(parsed.obras)) {
      throw new Error('Invalid DB structure');
    }

    let changed = false;
    if (!Array.isArray(parsed.users)) {
      parsed.users = [];
      changed = true;
    }

    if ((parsed.seedVersion ?? 1) < CURRENT_SEED_VERSION) {
      const legacySeedIds = new Set([
        'obra-parque-aguas',
        'obra-galpao-anhanguera',
        'obra-clinica-jardins',
      ]);
      const filteredObras = parsed.obras.filter((o) => !legacySeedIds.has(o.id));
      if (filteredObras.length !== parsed.obras.length) {
        parsed.obras = filteredObras;
      }
      parsed.seedVersion = CURRENT_SEED_VERSION;
      changed = true;
    }

    if (changed) {
      saveDb(parsed);
    }
    memoryFallbackDb = parsed;
    return parsed;
  } catch {
    if (memoryFallbackDb) {
      return memoryFallbackDb;
    }
    const initial = createInitialDb();
    saveDb(initial);
    return initial;
  }
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(user: AuthUser): string {
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyLocalToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      sub: string;
      email: string;
      name: string;
      exp: number;
    };
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    const db = ensureDb();
    const userExists = (db.users ?? []).some((u) => u.id === payload.sub);
    if (!userExists) return null;
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      provider: 'local',
    };
  } catch {
    return null;
  }
}

const supabaseTokenCache = new Map<string, { user: AuthUser; expiresAt: number }>();

export async function verifySupabaseToken(
  token: string,
  cfg: { url: string; anonKey: string }
): Promise<AuthUser | null> {
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const cached = supabaseTokenCache.get(digest);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.user;
  }

  const cleanUrl = normalizeSupabaseUrl(cfg.url);
  const endpoint = `${cleanUrl}/auth/v1/user`;

  try {
    const resp = await fetch(endpoint, {
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!resp.ok) {
      const errorBody = await resp.text().catch(() => '');
      let parsedError: unknown = errorBody;
      try {
        parsedError = errorBody ? JSON.parse(errorBody) : null;
      } catch {
        // Keep raw text when response is not JSON
      }
      console.error('[SupabaseAuth] verifySupabaseToken rejected response:', {
        endpoint,
        status: resp.status,
        statusText: resp.statusText,
        error: parsedError,
      });
      return null;
    }

    const sbUser = (await resp.json()) as {
      id?: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
    };
    if (!sbUser.id) {
      console.error('[SupabaseAuth] verifySupabaseToken missing user id in payload:', {
        endpoint,
        keys: Object.keys(sbUser ?? {}),
      });
      return null;
    }

    const rawName =
      typeof sbUser.user_metadata?.full_name === 'string'
        ? sbUser.user_metadata.full_name
        : typeof sbUser.user_metadata?.name === 'string'
        ? sbUser.user_metadata.name
        : '';
    const authUser: AuthUser = {
      id: sbUser.id,
      email: sbUser.email ?? '',
      name: rawName.trim() || sbUser.email?.split('@')[0] || 'Usuário',
      provider: 'supabase',
    };
    supabaseTokenCache.set(digest, {
      user: authUser,
      expiresAt: Date.now() + 60_000,
    });
    return authUser;
  } catch (err) {
    console.error('[SupabaseAuth] verifySupabaseToken request failed:', {
      endpoint,
      message: err instanceof Error ? err.message : String(err),
      cause: err instanceof Error ? err.cause : undefined,
    });
    return null;
  }
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autenticação necessária para acessar a controladoria.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Token de acesso ausente.' });
      return;
    }

    const sbCfg = getSupabaseServerConfig();
    if (sbCfg) {
      const sbUser = await verifySupabaseToken(token, sbCfg);
      if (!sbUser) {
        res.status(401).json({ error: 'Sessão Supabase inválida ou expirada.' });
        return;
      }
      req.authUser = sbUser;
      req.authToken = token;
      next();
      return;
    }

    const localUser = verifyLocalToken(token);
    if (!localUser) {
      res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
      return;
    }
    req.authUser = localUser;
    next();
  } catch (err) {
    next(err);
  }
}

class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

interface DbObraRow {
  id: string;
  user_id: string;
  code: string;
  name: string;
  scope?: string | null;
  client: string;
  location: string;
  manager: string;
  status: ObraStatus;
  registration_year: number;
  start_date: string;
  end_date: string;
  contract_value: number | string;
  contract_mode?: 'fixed' | 'variable' | 'hh' | 'unit' | 'mixed';
  created_at?: string;
}

interface DbCentroCustoRow {
  id: string;
  obra_id: string;
  user_id: string;
  code: string;
  name: string;
  category: string;
  planned_budget: number | string;
  monthly_targets: Record<string, unknown> | null;
  created_at?: string;
}

interface DbLancamentoRow {
  id: string;
  obra_id: string;
  cost_center_id: string | null;
  user_id: string;
  cost_category: string | null;
  type: LancamentoType;
  entry_date: string;
  description: string;
  supplier_or_client: string;
  document_number: string;
  unit?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  amount: number | string;
  received_amount?: number | string | null;
  competence_date?: string | null;
  due_date?: string | null;
  settlement_date?: string | null;
  expected_net_amount?: number | string | null;
  reserve_breakdown?: Lancamento['reserveBreakdown'] | null;
  status: LancamentoPaymentStatus;
  created_at?: string;
}

function getSupabaseContext(req: AuthenticatedRequest): {
  client: SupabaseClient;
  userId: string;
} | null {
  const sbCfg = getSupabaseServerConfig();
  if (!sbCfg || !req.authToken || !req.authUser || req.authUser.provider !== 'supabase') {
    return null;
  }
  const client = createClient(sbCfg.url, sbCfg.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${req.authToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return { client, userId: req.authUser.id };
}

function throwSupabaseError(
  context: string,
  error: { code?: string; message?: string; details?: string; hint?: string }
): never {
  const isSchemaMissing =
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === '42703' ||
    error.code === 'PGRST204';

  if (isSchemaMissing) {
    console.warn(`[SupabaseDB] ${context} (setup SQL pendente):`, {
      code: error.code,
      message: error.message,
    });
  } else {
    console.error(`[SupabaseDB] ${context}:`, {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
  }

  if (error.code === '42501') {
    const detail = error.message ? ` (${error.message})` : '';
    throw new HttpError(
      403,
      `Permissão negada no Supabase (RLS/GRANT)${detail}. Execute o script supabase/setup_completo.sql no SQL Editor do Supabase.`,
      'SUPABASE_PERMISSION_DENIED'
    );
  }
  if (error.code === '42P01' || error.code === 'PGRST205') {
    throw new HttpError(
      503,
      'Tabelas não encontradas no Supabase (public.obras / centros_custo / lancamentos). Execute o script supabase/setup_completo.sql no SQL Editor do Supabase.',
      'SUPABASE_SCHEMA_MISSING'
    );
  }
  if (error.code === '23505') {
    throw new HttpError(409, 'Já existe um registro com este identificador.');
  }
  if (
    error.code === '23503' ||
    error.code === '23514' ||
    error.code === '22P02' ||
    error.code === '22007' ||
    error.code === '22008'
  ) {
    throw new HttpError(400, 'Dados inválidos ou inconsistentes para gravação no banco.');
  }
  if (error.code === '42703' || error.code === 'PGRST204') {
    throw new HttpError(
      503,
      'Esquema do banco desatualizado no Supabase. Execute o script supabase/setup_completo.sql no SQL Editor do Supabase.',
      'SUPABASE_SCHEMA_MISSING'
    );
  }
  if (error.code === 'PGRST301' || error.code === 'PGRST302') {
    throw new HttpError(401, 'Sessão Supabase expirada ou inválida. Entre novamente.');
  }
  if (error.code === 'PGRST116') {
    throw new HttpError(404, 'Registro não encontrado.');
  }
  const detail = [error.code, error.message].filter(Boolean).join(': ');
  throw new HttpError(
    500,
    detail
      ? `Erro ao consultar ou gravar dados no Supabase (${detail}).`
      : 'Erro ao consultar ou gravar dados no Supabase.'
  );
}

function mapDbCentroCusto(row: DbCentroCustoRow): CentroCusto {
  const monthlyTargets = parseMonthlyTargets(row.monthly_targets);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    plannedBudget: Number(row.planned_budget) || 0,
    ...(monthlyTargets ? { monthlyTargets } : {}),
  };
}

function mapDbLancamento(row: DbLancamentoRow): Lancamento {
  const parsedQty =
    row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : NaN;
  const parsedUnitPrice =
    row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : NaN;
  return {
    id: row.id,
    costCenterId: row.cost_center_id ?? null,
    ...(row.cost_category ? { costCategory: row.cost_category } : {}),
    type: row.type,
    date: String(row.entry_date).slice(0, 10),
    description: row.description,
    ...(row.unit ? { unit: row.unit } : {}),
    ...(Number.isFinite(parsedQty) && parsedQty > 0 ? { quantity: parsedQty } : {}),
    ...(Number.isFinite(parsedUnitPrice) && parsedUnitPrice >= 0
      ? { unitPrice: parsedUnitPrice }
      : {}),
    supplierOrClient: row.supplier_or_client,
    documentNumber: row.document_number,
    amount: Number(row.amount) || 0,
    ...(row.received_amount == null ? {} : {receivedAmount: Number(row.received_amount)}),
    ...(row.competence_date ? {competenceDate:row.competence_date} : {}),
    ...(row.due_date ? {dueDate:row.due_date} : {}),
    ...(row.settlement_date ? {settlementDate:row.settlement_date} : {}),
    ...(row.expected_net_amount == null ? {} : {expectedNetAmount:Number(row.expected_net_amount)}),
    ...(row.reserve_breakdown ? {reserveBreakdown:row.reserve_breakdown} : {}),
    status: row.status,
  };
}

function assembleObra(
  row: DbObraRow,
  costCenters: CentroCusto[],
  lancamentos: Lancamento[]
): Obra {
  const cleanedScope = typeof row.scope === 'string' ? row.scope.trim() : '';
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    ...(cleanedScope ? { scope: cleanedScope } : {}),
    client: row.client,
    location: row.location,
    manager: row.manager,
    status: row.status,
    registrationYear: row.registration_year,
    startDate: String(row.start_date).slice(0, 10),
    endDate: String(row.end_date).slice(0, 10),
    contractValue: Number(row.contract_value) || 0,
    contractMode: row.contract_mode && row.contract_mode !== 'fixed' ? 'variable' : 'fixed',
    modality: row.contract_mode === 'variable' ? (row.id === 'obra-659445b8' ? 'hh' : undefined) : row.contract_mode,
    costCenters,
    lancamentos,
  };
}

async function fetchAllObrasFromSupabase(sb: SupabaseClient): Promise<Obra[]> {
  const { data: obrasRows, error: obrasErr } = await sb
    .from('obras')
    .select('*')
    .order('created_at', { ascending: false });
  if (obrasErr) throwSupabaseError('fetchAllObras.obras', obrasErr);
  if (!obrasRows || obrasRows.length === 0) {
    const [ccProbe, lancProbe] = await Promise.all([
      sb.from('centros_custo').select('id').limit(1),
      sb
        .from('lancamentos')
        .select('id, unit, quantity, unit_price')
        .limit(1),
    ]);
    if (ccProbe.error) throwSupabaseError('fetchAllObras.probe.centros_custo', ccProbe.error);
    if (lancProbe.error) throwSupabaseError('fetchAllObras.probe.lancamentos', lancProbe.error);
    return [];
  }

  const [ccRes, lancRes] = await Promise.all([
    sb
      .from('centros_custo')
      .select('*')
      .order('created_at', { ascending: true }),
    sb
      .from('lancamentos')
      .select(
        'id, obra_id, cost_center_id, user_id, cost_category, type, entry_date, description, unit, quantity, unit_price, supplier_or_client, document_number, amount, received_amount, competence_date, due_date, settlement_date, expected_net_amount, reserve_breakdown, status, created_at'
      )
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (ccRes.error) throwSupabaseError('fetchAllObras.centros_custo', ccRes.error);
  if (lancRes.error) throwSupabaseError('fetchAllObras.lancamentos', lancRes.error);

  const ccByObra = new Map<string, CentroCusto[]>();
  for (const row of (ccRes.data ?? []) as DbCentroCustoRow[]) {
    const list = ccByObra.get(row.obra_id) ?? [];
    list.push(mapDbCentroCusto(row));
    ccByObra.set(row.obra_id, list);
  }

  const lancByObra = new Map<string, Lancamento[]>();
  for (const row of (lancRes.data ?? []) as DbLancamentoRow[]) {
    const list = lancByObra.get(row.obra_id) ?? [];
    list.push(mapDbLancamento(row));
    lancByObra.set(row.obra_id, list);
  }

  return (obrasRows as DbObraRow[]).map((row) =>
    assembleObra(row, ccByObra.get(row.id) ?? [], lancByObra.get(row.id) ?? [])
  );
}

async function fetchSingleObraFromSupabase(
  sb: SupabaseClient,
  obraId: string
): Promise<Obra | null> {
  const { data: obraRow, error: obraErr } = await sb
    .from('obras')
    .select('*')
    .eq('id', obraId)
    .maybeSingle();
  if (obraErr) throwSupabaseError('fetchSingleObra.obra', obraErr);
  if (!obraRow) return null;

  const [ccRes, lancRes] = await Promise.all([
    sb
      .from('centros_custo')
      .select('*')
      .eq('obra_id', obraId)
      .order('created_at', { ascending: true }),
    sb
      .from('lancamentos')
      .select('*')
      .eq('obra_id', obraId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (ccRes.error) throwSupabaseError('fetchSingleObra.centros_custo', ccRes.error);
  if (lancRes.error) throwSupabaseError('fetchSingleObra.lancamentos', lancRes.error);

  return assembleObra(
    obraRow as DbObraRow,
    ((ccRes.data ?? []) as DbCentroCustoRow[]).map(mapDbCentroCusto),
    ((lancRes.data ?? []) as DbLancamentoRow[]).map(mapDbLancamento)
  );
}

function isValidIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function parseNonNegativeNumber(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function parsePositiveNumber(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function parsePositiveQuantity(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 10000) / 10000;
}

function cleanText(val: unknown, maxLen = 160): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parseMonthlyTargets(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
    const num = parseNonNegativeNumber(val);
    if (num !== null) {
      result[key] = num;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

const VALID_OBRA_STATUSES: ObraStatus[] = [
  'Em Andamento',
  'Planejamento',
  'Concluída',
  'Pausada',
];

const VALID_ENTRY_TYPES: LancamentoType[] = [
  'custo_realizado',
  'custo_previsto',
  'receita',
];

const VALID_ENTRY_STATUSES: LancamentoPaymentStatus[] = [
  'Pago',
  'Pendente',
  'Previsto',
  'Reservado',
];

export function createApiApp(): express.Express {
  const app = express();
  const jsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const envStatus = getSupabaseEnvStatus();
    const db = ensureDb();
    const hasLocalUsers = (db.users ?? []).length > 0;
    if (envStatus.hasUrl && envStatus.hasKey) {
      res.json({
        provider: 'supabase',
        supabaseUrl: envStatus.url,
        supabaseAnonKey: envStatus.anonKey,
        hasLocalUsers,
      });
      return;
    }
    res.json({
      provider: 'local',
      hasLocalUsers,
      missingEnv: {
        url: !envStatus.hasUrl,
        key: !envStatus.hasKey,
      },
    });
  });

  app.post('/api/auth/register', (_req, res) => {
    if (getSupabaseServerConfig()) {
      res.status(400).json({
        error: 'O cadastro está configurado exclusivamente via autenticador Supabase.',
      });
      return;
    }
    res.status(503).json({
      error:
        'Autenticador Supabase não configurado neste servidor. Defina as variáveis SUPABASE_URL e SUPABASE_ANON_KEY no ambiente (Secrets, Vercel ou .env) e reinicie o deploy.',
    });
  });

  app.post('/api/auth/login', (_req, res) => {
    if (getSupabaseServerConfig()) {
      res.status(400).json({
        error: 'O login está configurado exclusivamente via autenticador Supabase.',
      });
      return;
    }
    res.status(503).json({
      error:
        'Autenticador Supabase não configurado neste servidor. Defina as variáveis SUPABASE_URL e SUPABASE_ANON_KEY no ambiente (Secrets, Vercel ou .env) e reinicie o deploy.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    res.json({ user: req.authUser });
  });

  app.get(
    '/api/obras',
    requireAuth,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Vary', 'Authorization');
      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        try {
          const obras = await fetchAllObrasFromSupabase(sbCtx.client);
          res.json({ obras, schemaSetupRequired: false });
        } catch (err) {
          if (
            err instanceof HttpError &&
            (err.code === 'SUPABASE_SCHEMA_MISSING' || err.code === 'SUPABASE_PERMISSION_DENIED')
          ) {
            res.status(200).json({
              obras: [],
              schemaSetupRequired: true,
              setupMessage: err.message,
            });
            return;
          }
          throw err;
        }
        return;
      }
      const db = ensureDb();
      res.json({ obras: db.obras.map(toPublicObra), schemaSetupRequired: false });
    })
  );

  app.post(
    '/api/obras',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const code = cleanText(body.code, 24);
      const name = cleanText(body.name, 140);
      const scope = cleanText(body.scope, 1000);
      const client = cleanText(body.client, 140);
      const location = cleanText(body.location, 120) || 'Brasil';
      const manager = cleanText(body.manager, 100) || 'Controladoria';
      const status: ObraStatus = VALID_OBRA_STATUSES.includes(body.status)
        ? body.status
        : 'Em Andamento';
      const todayIso = new Date().toISOString().slice(0, 10);
      if (body.registrationYear !== undefined && (!Number.isInteger(body.registrationYear) || body.registrationYear < 1900 || body.registrationYear > 2100)) {
        res.status(400).json({error:'Ano de cadastro inválido.'});
        return;
      }
      const rawStartDate = cleanText(body.startDate, 10);
      const startDate = rawStartDate || todayIso;
      const rawEndDate = cleanText(body.endDate, 10);
      const endDate = rawEndDate || startDate;
      if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
        res.status(400).json({ error: 'Data de início ou término inválida.' });
        return;
      }
      if (body.contractMode !== undefined && !['fixed', 'variable'].includes(body.contractMode)) {
        res.status(400).json({ error: 'Modalidade de contrato inválida.' });
        return;
      }
      const modality = body.modality;
      if (!['fixed','hh','unit','mixed'].includes(modality)) {
        res.status(400).json({error:'Informe a modalidade contratual.'});
        return;
      }
      const contractMode = modality === 'fixed' ? 'fixed' : 'variable';
      const contractValue = contractMode === 'variable' ? 0 : parseNonNegativeNumber(body.contractValue);

      if (!code || !name || !client || contractValue === null) {
        res.status(400).json({
          error: 'Preencha código, nome da obra, cliente e receita contratada válida.',
        });
        return;
      }

      const rawCostCenters = Array.isArray(body.costCenters) ? body.costCenters : [];
      const costCenters: CentroCusto[] = rawCostCenters
        .map((cc: Record<string, unknown>, _idx: number) => {
          const ccName = cleanText(cc.name, 100);
          const ccCode = cleanText(cc.code, 20) || code;
          const ccCat = cleanText(cc.category, 60) || 'Geral';
          const budget = parseNonNegativeNumber(cc.plannedBudget) ?? 0;
          const monthlyTargets = parseMonthlyTargets(cc.monthlyTargets);
          if (!ccName) return null;
          return {
            id: `cc-${crypto.randomUUID().slice(0, 8)}`,
            code: ccCode,
            name: ccName,
            category: ccCat,
            plannedBudget: budget,
            ...(monthlyTargets ? { monthlyTargets } : {}),
          };
        })
        .filter((x: CentroCusto | null): x is CentroCusto => x !== null);

      const totalPlanned = costCenters.reduce((acc, c) => acc + c.plannedBudget, 0);
      if (costCenters.length === 0 || totalPlanned < 0) {
        res.status(400).json({
          error:
            'Cada obra precisa de um centro de custo com valor previsto válido (maior ou igual a zero).',
        });
        return;
      }
      if (costCenters.length > 1) {
        res.status(400).json({
          error: 'Cada obra deve possuir apenas um centro de custo dedicado.',
        });
        return;
      }

      const newObraId = `obra-${crypto.randomUUID().slice(0, 8)}`;
      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb, userId } = sbCtx;
        const baseInsert: Record<string, unknown> = {
          id: newObraId,
          user_id: userId,
          code,
          name,
          client,
          location,
          manager,
          status,
          registration_year: body.registrationYear,
          start_date: startDate,
          end_date: endDate,
          contract_value: contractValue,
          contract_mode: modality,
        };
        let { error: obraErr } = await sb.from('obras').insert(
          scope ? { ...baseInsert, scope } : baseInsert
        );
        if (obraErr && (obraErr.code === '42703' || obraErr.code === 'PGRST204') && scope) {
          const retry = await sb.from('obras').insert(baseInsert);
          obraErr = retry.error;
        }
        if (obraErr) throwSupabaseError('createObra.obra', obraErr);

        const ccRows = costCenters.map((cc) => ({
          id: cc.id,
          obra_id: newObraId,
          user_id: userId,
          code: cc.code,
          name: cc.name,
          category: cc.category,
          planned_budget: cc.plannedBudget,
          monthly_targets: cc.monthlyTargets ?? {},
        }));
        const { error: ccErr } = await sb.from('centros_custo').insert(ccRows);
        if (ccErr) {
          await sb.from('obras').delete().eq('id', newObraId);
          throwSupabaseError('createObra.centros_custo', ccErr);
        }

        const created = await fetchSingleObraFromSupabase(sb, newObraId);
        if (!created) {
          throw new HttpError(500, 'Obra criada, mas não foi possível recarregar os dados.');
        }
        res.status(201).json({ obra: created });
        return;
      }

      const newObra: StoredObra = {
        id: newObraId,
        userId: req.authUser?.id,
        code,
        name,
        ...(scope ? { scope } : {}),
        client,
        location,
        manager,
        status,
        registrationYear: body.registrationYear ?? Number(todayIso.slice(0,4)),
        startDate,
        endDate,
        contractValue,
        contractMode, modality,
        costCenters,
        lancamentos: [],
      };

      const db = ensureDb();
      db.obras.unshift(newObra);
      saveDb(db);
      res.status(201).json({ obra: toPublicObra(newObra) });
    })
  );

  app.patch(
    '/api/obras/:obraId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      if (body.registrationYear !== undefined && (!Number.isInteger(body.registrationYear) || body.registrationYear < 1900 || body.registrationYear > 2100)) {
        res.status(400).json({error:'Ano de cadastro inválido.'});
        return;
      }
      const sbCtx = getSupabaseContext(req);

      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { obraId } = req.params;
        const updates: Record<string, unknown> = {};
        if (body.registrationYear !== undefined) updates.registration_year = body.registrationYear;

        if (body.code !== undefined) {
          const code = cleanText(body.code, 24);
          if (!code) {
            res.status(400).json({ error: 'Código inválido.' });
            return;
          }
          updates.code = code;
        }
        if (body.name !== undefined) {
          const name = cleanText(body.name, 140);
          if (!name) {
            res.status(400).json({ error: 'Nome da obra inválido.' });
            return;
          }
          updates.name = name;
        }
        if (body.scope !== undefined) {
          updates.scope = cleanText(body.scope, 1000);
        }
        if (body.client !== undefined) {
          const client = cleanText(body.client, 140);
          if (!client) {
            res.status(400).json({ error: 'Cliente inválido.' });
            return;
          }
          updates.client = client;
        }
        if (body.location !== undefined) {
          updates.location = cleanText(body.location, 120) || 'Brasil';
        }
        if (body.manager !== undefined) {
          updates.manager = cleanText(body.manager, 100) || 'Controladoria';
        }
        if (body.startDate !== undefined) {
          const startDate = cleanText(body.startDate, 10);
          if (!isValidIsoDate(startDate)) {
            res.status(400).json({ error: 'Data de início inválida.' });
            return;
          }
          updates.start_date = startDate;
        }
        if (body.endDate !== undefined) {
          const endDate = cleanText(body.endDate, 10);
          if (!isValidIsoDate(endDate)) {
            res.status(400).json({ error: 'Data de término inválida.' });
            return;
          }
          updates.end_date = endDate;
        }
        if (body.status !== undefined && VALID_OBRA_STATUSES.includes(body.status)) {
          updates.status = body.status;
        }
        if (body.contractMode !== undefined) {
          res.status(400).json({ error: 'A modalidade de contrato é definida somente no cadastro da obra.' });
          return;
        }
        if (body.contractValue !== undefined) {
          const val = parseNonNegativeNumber(body.contractValue);
          if (val === null) {
            res.status(400).json({ error: 'Valor do contrato inválido.' });
            return;
          }
          updates.contract_value = val;
        }

        if (Object.keys(updates).length > 0) {
          let { data: updatedRow, error: updErr } = await sb
            .from('obras')
            .update(updates)
            .eq('id', obraId)
            .select('id')
            .maybeSingle();
          if (
            updErr &&
            (updErr.code === '42703' || updErr.code === 'PGRST204') &&
            'scope' in updates
          ) {
            const { scope: _omitScope, ...updatesWithoutScope } = updates;
            if (Object.keys(updatesWithoutScope).length > 0) {
              const retry = await sb
                .from('obras')
                .update(updatesWithoutScope)
                .eq('id', obraId)
                .select('id')
                .maybeSingle();
              updatedRow = retry.data;
              updErr = retry.error;
            } else {
              updErr = null;
              updatedRow = { id: obraId };
            }
          }
          if (updErr) throwSupabaseError('updateObra', updErr);
          if (!updatedRow) {
            res.status(404).json({ error: 'Obra não encontrada.' });
            return;
          }
        }

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ obra });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }

      if (body.code !== undefined) {
        const code = cleanText(body.code, 24);
        if (!code) {
          res.status(400).json({ error: 'Código inválido.' });
          return;
        }
        obra.code = code;
      }
      if (body.name !== undefined) {
        const name = cleanText(body.name, 140);
        if (!name) {
          res.status(400).json({ error: 'Nome da obra inválido.' });
          return;
        }
        obra.name = name;
      }
      if (body.scope !== undefined) {
        const cleanedScope = cleanText(body.scope, 1000);
        if (cleanedScope) {
          obra.scope = cleanedScope;
        } else {
          delete obra.scope;
        }
      }
      if (body.client !== undefined) {
        const client = cleanText(body.client, 140);
        if (!client) {
          res.status(400).json({ error: 'Cliente inválido.' });
          return;
        }
        obra.client = client;
      }
      if (body.registrationYear !== undefined) obra.registrationYear = body.registrationYear;
      if (body.location !== undefined) obra.location = cleanText(body.location, 120) || 'Brasil';
      if (body.manager !== undefined) obra.manager = cleanText(body.manager, 100) || 'Controladoria';
      if (body.startDate !== undefined) {
        const startDate = cleanText(body.startDate, 10);
        if (!isValidIsoDate(startDate)) {
          res.status(400).json({ error: 'Data de início inválida.' });
          return;
        }
        obra.startDate = startDate;
      }
      if (body.endDate !== undefined) {
        const endDate = cleanText(body.endDate, 10);
        if (!isValidIsoDate(endDate)) {
          res.status(400).json({ error: 'Data de término inválida.' });
          return;
        }
        obra.endDate = endDate;
      }
      if (body.status !== undefined && VALID_OBRA_STATUSES.includes(body.status)) {
        obra.status = body.status;
      }
      if (body.contractMode !== undefined) {
        res.status(400).json({ error: 'A modalidade de contrato é definida somente no cadastro da obra.' });
        return;
      }
      if (obra.contractMode === 'variable') obra.contractValue = 0;
      else if (body.contractValue !== undefined) {
        const val = parseNonNegativeNumber(body.contractValue);
        if (val === null) {
          res.status(400).json({ error: 'Valor do contrato inválido.' });
          return;
        }
        obra.contractValue = val;
      }

      saveDb(db);
      res.json({ obra: toPublicObra(obra) });
    })
  );

  app.delete(
    '/api/obras/:obraId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { data, error } = await sb
          .from('obras')
          .delete()
          .eq('id', req.params.obraId)
          .select('id')
          .maybeSingle();
        if (error) throwSupabaseError('deleteObra', error);
        if (!data) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ ok: true });
        return;
      }

      const db = ensureDb();
      const idx = db.obras.findIndex((o) => o.id === req.params.obraId);
      if (idx === -1) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      db.obras.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/obras/:obraId/cost-centers',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const code = cleanText(body.code, 20);
      const name = cleanText(body.name, 100);
      const category = cleanText(body.category, 60) || 'Geral';
      const plannedBudget = parseNonNegativeNumber(body.plannedBudget);
      const monthlyTargets = parseMonthlyTargets(body.monthlyTargets);

      if (!code || !name || plannedBudget === null) {
        res.status(400).json({
          error: 'Informe código, nome e orçamento previsto do centro de custo.',
        });
        return;
      }

      const cc: CentroCusto = {
        id: `cc-${crypto.randomUUID().slice(0, 8)}`,
        code,
        name,
        category,
        plannedBudget,
        ...(monthlyTargets ? { monthlyTargets } : {}),
      };

      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb, userId } = sbCtx;
        const { obraId } = req.params;
        const { data: existingObra, error: checkErr } = await sb
          .from('obras')
          .select('id')
          .eq('id', obraId)
          .maybeSingle();
        if (checkErr) throwSupabaseError('createCostCenter.checkObra', checkErr);
        if (!existingObra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }

        const { data: existingCcs, error: existingCcsErr } = await sb
          .from('centros_custo')
          .select('id')
          .eq('obra_id', obraId);
        if (existingCcsErr) throwSupabaseError('createCostCenter.checkExisting', existingCcsErr);
        if ((existingCcs ?? []).length >= 1) {
          res.status(400).json({
            error:
              'Cada obra possui apenas um centro de custo dedicado. Edite o centro de custo existente para ajustar orçamento ou metas.',
          });
          return;
        }

        const { error: insertErr } = await sb.from('centros_custo').insert({
          id: cc.id,
          obra_id: obraId,
          user_id: userId,
          code: cc.code,
          name: cc.name,
          category: cc.category,
          planned_budget: cc.plannedBudget,
          monthly_targets: cc.monthlyTargets ?? {},
        });
        if (insertErr) throwSupabaseError('createCostCenter.insert', insertErr);

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.status(201).json({ obra, costCenter: cc });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      if (obra.costCenters.length >= 1) {
        res.status(400).json({
          error:
            'Cada obra possui apenas um centro de custo dedicado. Edite o centro de custo existente para ajustar orçamento ou metas.',
        });
        return;
      }

      obra.costCenters.push(cc);
      saveDb(db);
      res.status(201).json({ obra: toPublicObra(obra), costCenter: cc });
    })
  );

  app.patch(
    '/api/obras/:obraId/cost-centers/:ccId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const sbCtx = getSupabaseContext(req);

      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { obraId, ccId } = req.params;

        const { data: existingCc, error: ccErr } = await sb
          .from('centros_custo')
          .select('*')
          .eq('id', ccId)
          .eq('obra_id', obraId)
          .maybeSingle();
        if (ccErr) throwSupabaseError('updateCostCenter.find', ccErr);
        if (!existingCc) {
          const { data: existingObra, error: obraErr } = await sb
            .from('obras')
            .select('id')
            .eq('id', obraId)
            .maybeSingle();
          if (obraErr) throwSupabaseError('updateCostCenter.checkObra', obraErr);
          res.status(404).json({
            error: existingObra ? 'Centro de custo não encontrado.' : 'Obra não encontrada.',
          });
          return;
        }

        const updates: Record<string, unknown> = {};
        if (body.code !== undefined) {
          const code = cleanText(body.code, 20);
          if (!code) {
            res.status(400).json({ error: 'Código inválido.' });
            return;
          }
          updates.code = code;
        }
        if (body.name !== undefined) {
          const name = cleanText(body.name, 100);
          if (!name) {
            res.status(400).json({ error: 'Nome inválido.' });
            return;
          }
          updates.name = name;
        }
        if (body.category !== undefined) {
          updates.category = cleanText(body.category, 60) || 'Geral';
        }
        if (body.plannedBudget !== undefined) {
          const budget = parseNonNegativeNumber(body.plannedBudget);
          if (budget === null) {
            res.status(400).json({ error: 'Valor previsto inválido.' });
            return;
          }
          updates.planned_budget = budget;
        }
        if (body.monthlyTargets !== undefined) {
          updates.monthly_targets = parseMonthlyTargets(body.monthlyTargets) ?? {};
        }

        let updatedRow = existingCc as DbCentroCustoRow;
        if (Object.keys(updates).length > 0) {
          const { data: upd, error: updErr } = await sb
            .from('centros_custo')
            .update(updates)
            .eq('id', ccId)
            .eq('obra_id', obraId)
            .select('*')
            .single();
          if (updErr) throwSupabaseError('updateCostCenter.update', updErr);
          updatedRow = upd as DbCentroCustoRow;
        }

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ obra, costCenter: mapDbCentroCusto(updatedRow) });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      const cc = obra.costCenters.find((c) => c.id === req.params.ccId);
      if (!cc) {
        res.status(404).json({ error: 'Centro de custo não encontrado.' });
        return;
      }

      if (body.code !== undefined) {
        const code = cleanText(body.code, 20);
        if (!code) {
          res.status(400).json({ error: 'Código inválido.' });
          return;
        }
        cc.code = code;
      }
      if (body.name !== undefined) {
        const name = cleanText(body.name, 100);
        if (!name) {
          res.status(400).json({ error: 'Nome inválido.' });
          return;
        }
        cc.name = name;
      }
      if (body.category !== undefined) {
        cc.category = cleanText(body.category, 60) || 'Geral';
      }
      if (body.plannedBudget !== undefined) {
        const budget = parseNonNegativeNumber(body.plannedBudget);
        if (budget === null) {
          res.status(400).json({ error: 'Valor previsto inválido.' });
          return;
        }
        cc.plannedBudget = budget;
      }
      if (body.monthlyTargets !== undefined) {
        const parsedTargets = parseMonthlyTargets(body.monthlyTargets);
        if (parsedTargets) {
          cc.monthlyTargets = parsedTargets;
        } else {
          delete cc.monthlyTargets;
        }
      }

      saveDb(db);
      res.json({ obra: toPublicObra(obra), costCenter: cc });
    })
  );

  app.delete(
    '/api/obras/:obraId/cost-centers/:ccId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { obraId, ccId } = req.params;
        const { data: obraCcs, error: countErr } = await sb
          .from('centros_custo')
          .select('id')
          .eq('obra_id', obraId);
        if (countErr) throwSupabaseError('deleteCostCenter.count', countErr);
        if ((obraCcs ?? []).length <= 1 && (obraCcs ?? []).some((c) => c.id === ccId)) {
          res.status(400).json({
            error: 'Não é possível excluir o único centro de custo da obra.',
          });
          return;
        }

        const { data: deleted, error: delErr } = await sb
          .from('centros_custo')
          .delete()
          .eq('id', ccId)
          .eq('obra_id', obraId)
          .select('id')
          .maybeSingle();
        if (delErr) throwSupabaseError('deleteCostCenter', delErr);
        if (!deleted) {
          const { data: existingObra, error: obraErr } = await sb
            .from('obras')
            .select('id')
            .eq('id', obraId)
            .maybeSingle();
          if (obraErr) throwSupabaseError('deleteCostCenter.checkObra', obraErr);
          res.status(404).json({
            error: existingObra ? 'Centro de custo não encontrado.' : 'Obra não encontrada.',
          });
          return;
        }

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ obra });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      const idx = obra.costCenters.findIndex((c) => c.id === req.params.ccId);
      if (idx === -1) {
        res.status(404).json({ error: 'Centro de custo não encontrado.' });
        return;
      }
      if (obra.costCenters.length <= 1) {
        res.status(400).json({
          error: 'Não é possível excluir o único centro de custo da obra.',
        });
        return;
      }
      obra.costCenters.splice(idx, 1);
      obra.lancamentos = obra.lancamentos.filter(
        (l) => l.costCenterId !== req.params.ccId
      );
      saveDb(db);
      res.json({ obra: toPublicObra(obra) });
    })
  );

  app.post(
    '/api/obras/:obraId/entries',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const dateFields = ['competenceDate','dueDate','settlementDate'] as const;
      for(const field of dateFields) {
        if(body[field] != null && body[field] !== '' && (typeof body[field] !== 'string' || !isValidIsoDate(body[field]))) {
          res.status(400).json({error:'Data financeira inválida.'}); return;
        }
      }
      if(body.expectedNetAmount != null && parseNonNegativeNumber(body.expectedNetAmount) === null) {
        res.status(400).json({error:'Valor líquido previsto inválido.'}); return;
      }

      const type: LancamentoType | null = VALID_ENTRY_TYPES.includes(body.type)
        ? body.type
        : null;
      const description = cleanText(body.description, 180);
      const supplierOrClient = cleanText(body.supplierOrClient, 120) || 'Não informado';
      const documentNumber = cleanText(body.documentNumber, 40) || 'S/N';
      const rawDate = cleanText(body.date, 10);
      const date = rawDate || new Date().toISOString().slice(0, 10);
      if (!isValidIsoDate(date)) {
        res.status(400).json({ error: 'Data do lançamento inválida.' });
        return;
      }
      const amount = parsePositiveNumber(body.amount);
      let status: LancamentoPaymentStatus = VALID_ENTRY_STATUSES.includes(body.status)
        ? body.status
        : type === 'custo_previsto'
        ? 'Previsto'
        : 'Pago';

      if (!type || !description || amount === null) {
        res.status(400).json({
          error: 'Informe tipo, descrição e valor maior que zero para o lançamento.',
        });
        return;
      }

      if(status==='Reservado' && (type!=='custo_realizado'||!validReserveBreakdown(body.reserveBreakdown,amount)||body.settlementDate||body.dueDate||!body.competenceDate||!['Mão de Obra Direta','Mão de Obra Indireta'].includes(body.costCategory))){res.status(400).json({error:'Reserva exige competência, MOD/MOI e discriminação dos encargos; não pode ter baixa ou vencimento.'});return;}
      let receivedAmount: number | undefined;
      if (type === 'receita') {
        const submitted = body.receivedAmount !== undefined ? parseNonNegativeNumber(body.receivedAmount) : undefined;
        if (submitted === null) { res.status(400).json({error:'Valor recebido inválido.'}); return; }
        const settlement = resolveReceiptSettlement({
          measured: amount,
          requestedReceived: submitted,
          requestedStatus: VALID_ENTRY_STATUSES.includes(body.status) ? body.status : undefined,
        });
        if (settlement.ok === false) { res.status(400).json({error:settlement.error}); return; }
        receivedAmount = settlement.receivedAmount;
        status = settlement.status;
      }
      let unit: string | undefined;
      let quantity: number | undefined;
      let unitPrice: number | undefined;

      if (type !== 'receita') {
        const cleanedUnit = cleanText(body.unit, 24);
        if (cleanedUnit) {
          unit = cleanedUnit;
        }
        if (body.quantity !== undefined && body.quantity !== null && body.quantity !== '') {
          const parsedQty = parsePositiveQuantity(body.quantity);
          if (parsedQty === null) {
            res.status(400).json({
              error: 'Quantidade inválida. Informe um número maior que zero.',
            });
            return;
          }
          quantity = parsedQty;
        }
        if (body.unitPrice !== undefined && body.unitPrice !== null && body.unitPrice !== '') {
          const parsedUp = parseNonNegativeNumber(body.unitPrice);
          if (parsedUp === null) {
            res.status(400).json({ error: 'Valor unitário inválido.' });
            return;
          }
          unitPrice = parsedUp;
        } else if (quantity !== undefined && quantity > 0) {
          unitPrice = Math.round((amount / quantity) * 100) / 100;
        }
      }

      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb, userId } = sbCtx;
        const { obraId } = req.params;

        const { data: existingObra, error: obraErr } = await sb
          .from('obras')
          .select('id')
          .eq('id', obraId)
          .maybeSingle();
        if (obraErr) throwSupabaseError('createEntry.checkObra', obraErr);
        if (!existingObra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }

        let costCenterId: string | null = null;
        let costCategory: string | undefined;
        if (type !== 'receita') {
          const requestedCc = cleanText(body.costCenterId, 40);
          if (!requestedCc) {
            res.status(400).json({
              error: 'Selecione um centro de custo válido da obra para este lançamento.',
            });
            return;
          }
          const { data: foundCc, error: ccErr } = await sb
            .from('centros_custo')
            .select('id, category')
            .eq('id', requestedCc)
            .eq('obra_id', obraId)
            .maybeSingle();
          if (ccErr) throwSupabaseError('createEntry.checkCostCenter', ccErr);
          if (!foundCc) {
            res.status(400).json({
              error: 'Selecione um centro de custo válido da obra para este lançamento.',
            });
            return;
          }
          costCenterId = foundCc.id;
          costCategory = cleanText(body.costCategory, 60) || foundCc.category;
        }

        const entry: Lancamento = {
          id: `l-${crypto.randomUUID().slice(0, 8)}`,
          costCenterId,
          ...(costCategory ? { costCategory } : {}),
          type,
          date,
          description,
          ...(unit ? { unit } : {}),
          ...(quantity !== undefined ? { quantity } : {}),
          ...(unitPrice !== undefined ? { unitPrice } : {}),
          supplierOrClient,
          documentNumber,
          amount,
          ...(receivedAmount === undefined ? {} : {receivedAmount}),
          ...(body.competenceDate ? {competenceDate:body.competenceDate} : {}),
          ...(body.dueDate ? {dueDate:body.dueDate} : {}),
          ...(body.settlementDate ? {settlementDate:body.settlementDate} : {}),
          ...(body.expectedNetAmount != null && type==='receita' ? {expectedNetAmount:Number(body.expectedNetAmount)} : {}),
          ...(status==='Reservado'?{reserveBreakdown:body.reserveBreakdown}:{}),
          status,
        };

        const insertPayload: Record<string, unknown> = {
          id: entry.id,
          obra_id: obraId,
          cost_center_id: entry.costCenterId,
          user_id: userId,
          cost_category: entry.costCategory ?? null,
          type: entry.type,
          entry_date: entry.date,
          description: entry.description,
          supplier_or_client: entry.supplierOrClient,
          document_number: entry.documentNumber,
          amount: entry.amount,
          ...(receivedAmount === undefined ? {} : {received_amount: receivedAmount}),
          competence_date:entry.competenceDate??null,
          due_date:entry.dueDate??null,
          settlement_date:entry.settlementDate??null,
          expected_net_amount:entry.expectedNetAmount??null,
          reserve_breakdown:entry.reserveBreakdown??null,
          status: entry.status,
        };
        if (entry.unit !== undefined) insertPayload.unit = entry.unit;
        if (entry.quantity !== undefined) insertPayload.quantity = entry.quantity;
        if (entry.unitPrice !== undefined) insertPayload.unit_price = entry.unitPrice;

        const { error: insertErr } = await sb.from('lancamentos').insert(insertPayload);
        if (insertErr) throwSupabaseError('createEntry.insert', insertErr);

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.status(201).json({ obra, entry });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }

      let costCenterId: string | null = null;
      let costCategory: string | undefined;
      if (type !== 'receita') {
        const requestedCc = cleanText(body.costCenterId, 40);
        const foundCc = obra.costCenters.find((c) => c.id === requestedCc);
        if (!foundCc) {
          res.status(400).json({
            error: 'Selecione um centro de custo válido da obra para este lançamento.',
          });
          return;
        }
        costCenterId = foundCc.id;
        costCategory = cleanText(body.costCategory, 60) || foundCc.category;
      }

      const entry: Lancamento = {
        id: `l-${crypto.randomUUID().slice(0, 8)}`,
        costCenterId,
        ...(costCategory ? { costCategory } : {}),
        type,
        date,
        description,
        ...(unit ? { unit } : {}),
        ...(quantity !== undefined ? { quantity } : {}),
        ...(unitPrice !== undefined ? { unitPrice } : {}),
        supplierOrClient,
        documentNumber,
        amount,
          ...(receivedAmount === undefined ? {} : {receivedAmount}),
          ...(body.competenceDate ? {competenceDate:body.competenceDate} : {}),
          ...(body.dueDate ? {dueDate:body.dueDate} : {}),
          ...(body.settlementDate ? {settlementDate:body.settlementDate} : {}),
          ...(body.expectedNetAmount != null && type==='receita' ? {expectedNetAmount:Number(body.expectedNetAmount)} : {}),
          ...(status==='Reservado'?{reserveBreakdown:body.reserveBreakdown}:{}),
        status,
      };

      obra.lancamentos.unshift(entry);
      saveDb(db);
      res.status(201).json({ obra: toPublicObra(obra), entry });
    })
  );

  app.patch(
    '/api/obras/:obraId/entries/:entryId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const dateFields = ['competenceDate','dueDate','settlementDate'] as const;
      for(const field of dateFields) {
        if(body[field] != null && body[field] !== '' && (typeof body[field] !== 'string' || !isValidIsoDate(body[field]))) {
          res.status(400).json({error:'Data financeira inválida.'}); return;
        }
      }
      if(body.expectedNetAmount != null && parseNonNegativeNumber(body.expectedNetAmount) === null) {
        res.status(400).json({error:'Valor líquido previsto inválido.'}); return;
      }

      const sbCtx = getSupabaseContext(req);

      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { obraId, entryId } = req.params;

        const { data: existingRow, error: findErr } = await sb
          .from('lancamentos')
          .select('*')
          .eq('id', entryId)
          .eq('obra_id', obraId)
          .maybeSingle();
        if (findErr) throwSupabaseError('updateEntry.find', findErr);
        if (!existingRow) {
          const { data: existingObra, error: obraErr } = await sb
            .from('obras')
            .select('id')
            .eq('id', obraId)
            .maybeSingle();
          if (obraErr) throwSupabaseError('updateEntry.checkObra', obraErr);
          res.status(404).json({
            error: existingObra ? 'Lançamento não encontrado.' : 'Obra não encontrada.',
          });
          return;
        }

        const existing = existingRow as DbLancamentoRow;
        const type: LancamentoType = VALID_ENTRY_TYPES.includes(body.type)
          ? body.type
          : existing.type;
        const updates: Record<string, unknown> = { type };
        for (const [field,column] of [['competenceDate','competence_date'],['dueDate','due_date'],['settlementDate','settlement_date']] as const)
          if(body[field]!==undefined) updates[column]=body[field]||null;
        if(body.expectedNetAmount!==undefined) updates.expected_net_amount=body.expectedNetAmount==null?null:Number(body.expectedNetAmount);
        if(type!=='receita') updates.expected_net_amount=null;

        if (body.description !== undefined) {
          const description = cleanText(body.description, 180);
          if (!description) {
            res.status(400).json({ error: 'Descrição inválida.' });
            return;
          }
          updates.description = description;
        }
        if (body.amount !== undefined) {
          const amount = parsePositiveNumber(body.amount);
          if (amount === null) {
            res.status(400).json({ error: 'Valor deve ser maior que zero.' });
            return;
          }
          updates.amount = amount;
        }
        if (body.date !== undefined) {
          const nextDate = cleanText(body.date, 10) || String(existing.entry_date).slice(0, 10);
          if (!isValidIsoDate(nextDate)) {
            res.status(400).json({ error: 'Data do lançamento inválida.' });
            return;
          }
          updates.entry_date = nextDate;
        }
        if (body.supplierOrClient !== undefined) {
          updates.supplier_or_client = cleanText(body.supplierOrClient, 120) || 'Não informado';
        }
        if (body.documentNumber !== undefined) {
          updates.document_number = cleanText(body.documentNumber, 40) || 'S/N';
        }
        if (body.status !== undefined && VALID_ENTRY_STATUSES.includes(body.status)) {
          updates.status = body.status;
        }

        if (type === 'receita') {
          updates.cost_center_id = null;
          updates.cost_category = null;
          if (existing.unit || existing.quantity !== null || existing.unit_price !== null) {
            updates.unit = null;
            updates.quantity = null;
            updates.unit_price = null;
          }
        } else {
          const targetCcId =
            body.costCenterId !== undefined
              ? cleanText(body.costCenterId, 40)
              : existing.cost_center_id ?? '';
          if (!targetCcId) {
            res.status(400).json({
              error: 'Selecione um centro de custo válido da obra para este lançamento.',
            });
            return;
          }
          const { data: foundCc, error: ccErr } = await sb
            .from('centros_custo')
            .select('id, category')
            .eq('id', targetCcId)
            .eq('obra_id', obraId)
            .maybeSingle();
          if (ccErr) throwSupabaseError('updateEntry.checkCostCenter', ccErr);
          if (!foundCc) {
            res.status(400).json({
              error: 'Selecione um centro de custo válido da obra para este lançamento.',
            });
            return;
          }
          updates.cost_center_id = foundCc.id;
          if (body.costCategory !== undefined) {
            const cat = cleanText(body.costCategory, 60);
            updates.cost_category = cat || foundCc.category;
          } else if (!existing.cost_category) {
            updates.cost_category = foundCc.category;
          }

          if (body.unit !== undefined) {
            const cleanedUnit = cleanText(body.unit, 24);
            updates.unit = cleanedUnit || null;
          }
          let effectiveQty =
            existing.quantity !== null && existing.quantity !== undefined
              ? Number(existing.quantity)
              : undefined;
          if (body.quantity !== undefined) {
            if (body.quantity === null || body.quantity === '') {
              updates.quantity = null;
              effectiveQty = undefined;
            } else {
              const parsedQty = parsePositiveQuantity(body.quantity);
              if (parsedQty === null) {
                res.status(400).json({
                  error: 'Quantidade inválida. Informe um número maior que zero.',
                });
                return;
              }
              updates.quantity = parsedQty;
              effectiveQty = parsedQty;
            }
          }
          const effectiveAmount =
            typeof updates.amount === 'number'
              ? updates.amount
              : Number(existing.amount) || 0;
          if (body.unitPrice !== undefined) {
            if (body.unitPrice === null || body.unitPrice === '') {
              updates.unit_price =
                effectiveQty && effectiveQty > 0
                  ? Math.round((effectiveAmount / effectiveQty) * 100) / 100
                  : null;
            } else {
              const parsedUp = parseNonNegativeNumber(body.unitPrice);
              if (parsedUp === null) {
                res.status(400).json({ error: 'Valor unitário inválido.' });
                return;
              }
              updates.unit_price = parsedUp;
            }
          } else if (
            (body.quantity !== undefined || body.amount !== undefined) &&
            effectiveQty &&
            effectiveQty > 0
          ) {
            updates.unit_price = Math.round((effectiveAmount / effectiveQty) * 100) / 100;
          }
        }

        if (type !== 'receita' && existing.received_amount != null) updates.received_amount = null;
        if (type === 'receita') {
          const submitted = body.receivedAmount !== undefined ? parseNonNegativeNumber(body.receivedAmount) : undefined;
          if (submitted === null) { res.status(400).json({error:'Valor recebido inválido.'}); return; }
          const settlement = resolveReceiptSettlement({
            measured: Number(updates.amount ?? existing.amount),
            requestedReceived: submitted,
            requestedStatus: VALID_ENTRY_STATUSES.includes(body.status) ? body.status : undefined,
            previous: existing.type === 'receita' ? {
              amount: Number(existing.amount),
              receivedAmount: existing.received_amount == null ? undefined : Number(existing.received_amount),
              status: existing.status,
            } : undefined,
          });
          if (settlement.ok === false) { res.status(400).json({error:settlement.error}); return; }
          updates.received_amount = settlement.receivedAmount;
          updates.status = settlement.status;
        }
        const effectiveStatus=updates.status??existing.status;
        if(existing.status==='Reservado'&&effectiveStatus!=='Reservado'){res.status(400).json({error:'Não transforme reserva em pagamento. Registre a liberação na reserva e o pagamento efetivo separadamente.'});return;}
        if(effectiveStatus==='Reservado'){
          const detail=body.reserveBreakdown??existing.reserve_breakdown;
          if(type!=='custo_realizado'||!validReserveBreakdown(detail,Number(updates.amount??existing.amount))||!['Mão de Obra Direta','Mão de Obra Indireta'].includes(String(updates.cost_category??existing.cost_category))){res.status(400).json({error:'Confira a composição e o tipo de mão de obra da reserva.'});return;}
          updates.reserve_breakdown=detail;updates.settlement_date=null;updates.due_date=null;
        }else updates.reserve_breakdown=null;
        const { data: updatedRow, error: updErr } = await sb
          .from('lancamentos')
          .update(updates)
          .eq('id', entryId)
          .eq('obra_id', obraId)
          .select('*')
          .single();
        if (updErr) throwSupabaseError('updateEntry.update', updErr);

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ obra, entry: mapDbLancamento(updatedRow as DbLancamentoRow) });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      const entry = obra.lancamentos.find((l) => l.id === req.params.entryId);
      if (!entry) {
        res.status(404).json({ error: 'Lançamento não encontrado.' });
        return;
      }

      const type: LancamentoType = VALID_ENTRY_TYPES.includes(body.type)
        ? body.type
        : entry.type;
      for(const field of dateFields) if(body[field]!==undefined) {
        if(body[field]) entry[field]=body[field]; else delete entry[field];
      }
      if(body.expectedNetAmount!==undefined) {
        if(body.expectedNetAmount==null) delete entry.expectedNetAmount;
        else entry.expectedNetAmount=Number(body.expectedNetAmount);
      }
      if(type!=='receita') delete entry.expectedNetAmount;
      if(entry.status==='Reservado'||body.status==='Reservado'){res.status(400).json({error:'Reservas exigem banco de dados conectado.'});return;}
      const previousReceipt = entry.type === 'receita'
        ? {amount: entry.amount, receivedAmount: entry.receivedAmount, status: entry.status}
        : undefined;

      if (body.description !== undefined) {
        const description = cleanText(body.description, 180);
        if (!description) {
          res.status(400).json({ error: 'Descrição inválida.' });
          return;
        }
        entry.description = description;
      }
      if (body.amount !== undefined) {
        const amount = parsePositiveNumber(body.amount);
        if (amount === null) {
          res.status(400).json({ error: 'Valor deve ser maior que zero.' });
          return;
        }
        entry.amount = amount;
      }
      if (body.date !== undefined) {
        const nextDate = cleanText(body.date, 10) || entry.date;
        if (!isValidIsoDate(nextDate)) {
          res.status(400).json({ error: 'Data do lançamento inválida.' });
          return;
        }
        entry.date = nextDate;
      }
      if (body.supplierOrClient !== undefined) {
        entry.supplierOrClient = cleanText(body.supplierOrClient, 120) || 'Não informado';
      }
      if (body.documentNumber !== undefined) {
        entry.documentNumber = cleanText(body.documentNumber, 40) || 'S/N';
      }
      if (body.status !== undefined && VALID_ENTRY_STATUSES.includes(body.status)) {
        entry.status = body.status;
      }

      if (type === 'receita') {
        const submitted = body.receivedAmount !== undefined ? parseNonNegativeNumber(body.receivedAmount) : undefined;
        if (submitted === null) { res.status(400).json({error:'Valor recebido inválido.'}); return; }
        const settlement = resolveReceiptSettlement({
          measured: entry.amount,
          requestedReceived: submitted,
          requestedStatus: VALID_ENTRY_STATUSES.includes(body.status) ? body.status : undefined,
          previous: previousReceipt,
        });
        if (settlement.ok === false) { res.status(400).json({error:settlement.error}); return; }
        entry.receivedAmount = settlement.receivedAmount;
        entry.status = settlement.status;
      } else {
        delete entry.receivedAmount;
      }
      entry.type = type;
      if (type === 'receita') {
        entry.costCenterId = null;
        delete entry.costCategory;
        delete entry.unit;
        delete entry.quantity;
        delete entry.unitPrice;
      } else {
        if (body.costCenterId !== undefined) {
          const requestedCc = cleanText(body.costCenterId, 40);
          const foundCc = obra.costCenters.find((c) => c.id === requestedCc);
          if (!foundCc) {
            res.status(400).json({
              error: 'Selecione um centro de custo válido da obra para este lançamento.',
            });
            return;
          }
          entry.costCenterId = foundCc.id;
        }
        if (body.costCategory !== undefined) {
          const cat = cleanText(body.costCategory, 60);
          if (cat) entry.costCategory = cat;
        }
        if (body.unit !== undefined) {
          const cleanedUnit = cleanText(body.unit, 24);
          if (cleanedUnit) {
            entry.unit = cleanedUnit;
          } else {
            delete entry.unit;
          }
        }
        if (body.quantity !== undefined) {
          if (body.quantity === null || body.quantity === '') {
            delete entry.quantity;
          } else {
            const parsedQty = parsePositiveQuantity(body.quantity);
            if (parsedQty === null) {
              res.status(400).json({
                error: 'Quantidade inválida. Informe um número maior que zero.',
              });
              return;
            }
            entry.quantity = parsedQty;
          }
        }
        if (body.unitPrice !== undefined) {
          if (body.unitPrice === null || body.unitPrice === '') {
            if (entry.quantity && entry.quantity > 0) {
              entry.unitPrice = Math.round((entry.amount / entry.quantity) * 100) / 100;
            } else {
              delete entry.unitPrice;
            }
          } else {
            const parsedUp = parseNonNegativeNumber(body.unitPrice);
            if (parsedUp === null) {
              res.status(400).json({ error: 'Valor unitário inválido.' });
              return;
            }
            entry.unitPrice = parsedUp;
          }
        } else if (
          (body.quantity !== undefined || body.amount !== undefined) &&
          entry.quantity &&
          entry.quantity > 0
        ) {
          entry.unitPrice = Math.round((entry.amount / entry.quantity) * 100) / 100;
        }
      }

      saveDb(db);
      res.json({ obra: toPublicObra(obra), entry });
    })
  );

  app.delete(
    '/api/obras/:obraId/entries/:entryId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sbCtx = getSupabaseContext(req);
      if (sbCtx) {
        const { client: sb } = sbCtx;
        const { obraId, entryId } = req.params;
        const { data: deleted, error: delErr } = await sb
          .from('lancamentos')
          .delete()
          .eq('id', entryId)
          .eq('obra_id', obraId)
          .select('id')
          .maybeSingle();
        if (delErr) throwSupabaseError('deleteEntry', delErr);
        if (!deleted) {
          const { data: existingObra, error: obraErr } = await sb
            .from('obras')
            .select('id')
            .eq('id', obraId)
            .maybeSingle();
          if (obraErr) throwSupabaseError('deleteEntry.checkObra', obraErr);
          res.status(404).json({
            error: existingObra ? 'Lançamento não encontrado.' : 'Obra não encontrada.',
          });
          return;
        }

        const obra = await fetchSingleObraFromSupabase(sb, obraId);
        if (!obra) {
          res.status(404).json({ error: 'Obra não encontrada.' });
          return;
        }
        res.json({ obra });
        return;
      }

      const db = ensureDb();
      const obra = db.obras.find((o) => o.id === req.params.obraId);
      if (!obra) {
        res.status(404).json({ error: 'Obra não encontrada.' });
        return;
      }
      const idx = obra.lancamentos.findIndex((l) => l.id === req.params.entryId);
      if (idx === -1) {
        res.status(404).json({ error: 'Lançamento não encontrado.' });
        return;
      }
      obra.lancamentos.splice(idx, 1);
      saveDb(db);
      res.json({ obra: toPublicObra(obra) });
    })
  );

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint da API não encontrado.' });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      if (err.code === 'SUPABASE_SCHEMA_MISSING') {
        console.warn(`[SupabaseDB] Setup pendente em ${req.method} ${req.path}: ${err.message}`);
      } else {
        console.error(`[API Error] ${req.method} ${req.path}:`, err);
      }
      if (res.headersSent) return;
      res.status(err.status).json({
        error: err.message,
        ...(err.code ? { code: err.code } : {}),
      });
      return;
    }
    console.error(`[API Error] ${req.method} ${req.path}:`, err);
    if (res.headersSent) return;
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
      return;
    }
    res.status(500).json({
      error: 'Erro interno ao processar a solicitação no servidor.',
    });
  });

  return app;
}

