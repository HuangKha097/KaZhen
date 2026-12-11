/** One owner per list or drawer. Cancel on filter change, close and unmount. */
export function adminRequestSignal(signal?: AbortSignal | null, timeoutMs = 20_000) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export function createAdminRequestScope() {
  let controller: AbortController | undefined;
  return {
    start() {
      controller?.abort();
      const next = new AbortController();
      controller = next;
      return { signal: next.signal, current: () => !next.signal.aborted };
    },
    cancel() { controller?.abort(); },
    capture() {
      const current = controller;
      return () => Boolean(current && current === controller && !current.signal.aborted);
    },
  };
}
