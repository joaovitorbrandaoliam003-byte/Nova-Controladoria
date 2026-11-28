import { COST_CATEGORIES, collectCustomCostCategories, type Obra } from '../types/construction';

const STORAGE_PREFIX = 'bo_custom_cost_categories_v1_';

function storageKey(userId?: string | null): string {
  return `${STORAGE_PREFIX}${userId || 'default'}`;
}

export function normalizeCategoryName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 60);
}

export function loadSavedCustomCategories(userId?: string | null): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const knownStandard = new Set<string>(COST_CATEGORIES as readonly string[]);
    const unique = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string') {
        const cleaned = normalizeCategoryName(item);
        if (cleaned && !knownStandard.has(cleaned)) {
          unique.add(cleaned);
        }
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  } catch {
    return [];
  }
}

export function persistCustomCategories(
  userId: string | null | undefined,
  categories: string[]
): string[] {
  const knownStandard = new Set<string>(COST_CATEGORIES as readonly string[]);
  const unique = new Set<string>();
  for (const cat of categories) {
    const cleaned = normalizeCategoryName(cat);
    if (cleaned && !knownStandard.has(cleaned)) {
      unique.add(cleaned);
    }
  }
  const sorted = Array.from(unique).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(sorted));
    } catch {
      // ignore storage quota errors gracefully
    }
  }
  return sorted;
}

export function addSavedCustomCategory(
  userId: string | null | undefined,
  category: string
): string[] {
  const cleaned = normalizeCategoryName(category);
  if (!cleaned) return loadSavedCustomCategories(userId);
  const current = loadSavedCustomCategories(userId);
  const existingLower = new Set(
    [...COST_CATEGORIES, ...current].map((c) => c.toLowerCase())
  );
  if (existingLower.has(cleaned.toLowerCase())) {
    return current;
  }
  return persistCustomCategories(userId, [...current, cleaned]);
}

export function removeSavedCustomCategory(
  userId: string | null | undefined,
  category: string
): string[] {
  const current = loadSavedCustomCategories(userId);
  const next = current.filter(
    (c) => c.toLowerCase() !== category.trim().toLowerCase()
  );
  return persistCustomCategories(userId, next);
}

export function renameSavedCustomCategory(
  userId: string | null | undefined,
  oldName: string,
  newName: string
): string[] {
  const cleanedNew = normalizeCategoryName(newName);
  if (!cleanedNew) return loadSavedCustomCategories(userId);
  const current = loadSavedCustomCategories(userId);
  const filtered = current.filter(
    (c) => c.toLowerCase() !== oldName.trim().toLowerCase()
  );
  return persistCustomCategories(userId, [...filtered, cleanedNew]);
}

export function mergeCustomCostCategories(
  obras: Obra[],
  savedCustom: string[]
): string[] {
  const knownStandard = new Set<string>(COST_CATEGORIES as readonly string[]);
  const merged = new Set<string>();
  for (const c of savedCustom) {
    const cleaned = normalizeCategoryName(c);
    if (cleaned && !knownStandard.has(cleaned)) {
      merged.add(cleaned);
    }
  }
  for (const c of collectCustomCostCategories(obras)) {
    const cleaned = normalizeCategoryName(c);
    if (cleaned && !knownStandard.has(cleaned)) {
      merged.add(cleaned);
    }
  }
  return Array.from(merged).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
