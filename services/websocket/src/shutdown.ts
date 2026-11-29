export type ShutdownOptions = {
  close(): Promise<void>;
  exit(code: number): void;
  /** Hard stop if `close()` never settles. Keep it under the 10 s platform limit. */
  hardExitMs?: number;
  log?(message: string): void;
};

/** Returns a handler for SIGTERM/SIGINT that closes once and always exits. */
export function createShutdown({
  close,
  exit,
  hardExitMs = 9_000,
  log = console.log,
}: ShutdownOptions) {
  let closing = false;
  return function shutdown(signal: string) {
    if (closing) return;
    closing = true;
    log(`[WS] ${signal} received, closing`);
    const hard = setTimeout(() => {
      log('[WS] shutdown timed out');
      exit(1);
    }, hardExitMs);
    hard.unref();
    close().then(
      () => {
        clearTimeout(hard);
        log('[WS] closed');
        exit(0);
      },
      (err: Error) => {
        clearTimeout(hard);
        log(`[WS] failed to close: ${err.message}`);
        exit(1);
      },
    );
  };
}
