// Canonicalize only the known identical legal/trading names, without changing
// movement descriptions, identities of other companies, or transfer routes.
export function canonicalCounterpartyName(name: string): string {
  return /^projetele\s+engenharia(?:\s+s\.?\s*a\.?)?$/i.test(name.trim())
    ? 'PROJETELE ENGENHARIA' : name;
}
