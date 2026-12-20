/** An already-confirmed snapshot stays visible while the next read is running. */
export function financialViewReady(confirmedObraId: string | null, obraId: string, requiredProvisionsReady: boolean): boolean {
  return confirmedObraId === obraId && requiredProvisionsReady;
}

/** Preserve object identity on identical background reads, avoiding derived-state resets. */
export function preserveUnchanged<T>(previous: T, fresh: T): T {
  return JSON.stringify(previous) === JSON.stringify(fresh) ? previous : fresh;
}

/** A focus event can fire while using native controls; only a timed/visible read requests a refresh. */
export function backgroundRefreshDue(visible: boolean, inFlight: boolean, lastStarted: number, now: number, interval: number): boolean {
  return visible && !inFlight && now-lastStarted >= interval;
}
