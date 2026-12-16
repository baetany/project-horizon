// Lightweight logger: keeps the last entries in memory so the QA panel and
// automated tests can read them, and mirrors to the console.
const MAX = 200;
const entries = [];
let errorCount = 0;

function push(level, args) {
  const msg = args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'object' ? safeJson(a) : String(a))).join(' ');
  entries.push({ t: performance.now(), level, msg });
  if (entries.length > MAX) entries.shift();
  if (level === 'error') errorCount++;
}
function safeJson(o) {
  try { return JSON.stringify(o); } catch { return String(o); }
}

export const log = {
  info: (...a) => { push('info', a); console.log('[Horizon]', ...a); },
  warn: (...a) => { push('warn', a); console.warn('[Horizon]', ...a); },
  error: (...a) => { push('error', a); console.error('[Horizon]', ...a); },
  entries: () => entries.slice(),
  errorCount: () => errorCount,
};

export class Emitter {
  constructor() { this._h = new Map(); }
  on(type, fn) {
    if (!this._h.has(type)) this._h.set(type, new Set());
    this._h.get(type).add(fn);
    return () => this._h.get(type)?.delete(fn);
  }
  emit(type, data) {
    const set = this._h.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(data); } catch (e) { log.error('event handler failed', type, e); }
    }
  }
}

// Global event bus used for loose coupling between systems.
export const bus = new Emitter();
