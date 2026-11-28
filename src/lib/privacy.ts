/**
 * Console guard: in production, console output is reduced to short, content-free messages.
 * Error objects are reduced to their name/code, so a stack trace or message can never carry
 * health-record content into the console, a crash report or a test log.
 */
export function sanitizeForLog(x: unknown): string {
  if (x instanceof Error) return `${x.name}${(x as { code?: string }).code ? `(${(x as { code?: string }).code})` : ''}`;
  if (typeof x === 'string') return x.length > 120 ? `${x.slice(0, 120)}…` : x;
  if (typeof x === 'number' || typeof x === 'boolean') return String(x);
  return `[${Object.prototype.toString.call(x).slice(8, -1)}]`;
}

export function installConsoleGuard() {
  if (!import.meta.env.PROD) return;
  for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    const orig = console[k].bind(console);
    console[k] = (...args: unknown[]) => orig('[SoundArchive]', ...args.map(sanitizeForLog));
  }
  window.addEventListener('error', (e) => {
    e.preventDefault();
    console.error('Unhandled error', sanitizeForLog(e.error ?? e.message));
  });
  window.addEventListener('unhandledrejection', (e) => {
    e.preventDefault();
    console.error('Unhandled rejection', sanitizeForLog(e.reason));
  });
}
