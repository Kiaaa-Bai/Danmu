/** Waits before listening again after the 1st, 2nd, 3rd… failure in a row (the last one repeats). */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 60_000];

export type Listen = (events: { ok(): void; error(err: unknown): void }) => () => void;

/**
 * Keeps a live listener going. Firestore ends a listener for good after an error (no network for long,
 * a quota or permission error), so this starts a new one after a pause that grows while it keeps failing.
 * Returns a stop function.
 */
export function keepListening(listen: Listen, delays = RETRY_DELAYS_MS): () => void {
  let stopped = false;
  let failures = 0;
  let unsubscribe = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    unsubscribe = listen({
      ok: () => {
        failures = 0;
      },
      error: (err) => {
        console.error('[danmu] listener failed', err);
        if (stopped) return;
        const delay = delays[Math.min(failures, delays.length - 1)]!;
        failures++;
        timer = setTimeout(start, delay);
      },
    });
  };
  start();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
  };
}
