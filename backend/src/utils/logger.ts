type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold: Level = (process.env.LOG_LEVEL as Level) || 'info';

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{8,}/g, // OpenAI / DeepSeek / Anthropic style keys
  /AIza[0-9A-Za-z_-]{20,}/g, // Google API keys
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi,
];

/** Removes anything that looks like a credential or inline image data. */
export function redact(input: string): string {
  return SECRET_PATTERNS.reduce((acc, re) => acc.replace(re, '[REDACTED]'), input);
}

function emit(level: Level, msg: string, meta?: Record<string, unknown>) {
  if (process.env.VITEST && level !== 'error') return;
  if (ORDER[level] < ORDER[threshold]) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: redact(msg), ...(meta ?? {}) });
  const safe = redact(line);
  if (level === 'error') console.error(safe);
  else if (level === 'warn') console.warn(safe);
  else console.log(safe);
}

export const logger = {
  setLevel(level: Level) {
    threshold = level;
  },
  debug: (m: string, meta?: Record<string, unknown>) => emit('debug', m, meta),
  info: (m: string, meta?: Record<string, unknown>) => emit('info', m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => emit('warn', m, meta),
  error: (m: string, meta?: Record<string, unknown>) => emit('error', m, meta),
};
