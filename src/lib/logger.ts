export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogFormat = 'pretty' | 'json';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const ANSI = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
} as const;

function shouldUseColor(): boolean {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR === '1') return true;
  return Boolean(process.stdout.isTTY);
}

function formatTime(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatMetaValue(val: unknown): string {
  if (typeof val === 'string') {
    return /\s/.test(val) ? JSON.stringify(val) : val;
  }
  if (typeof val === 'number' || typeof val === 'boolean' || val === null) {
    return String(val);
  }
  return JSON.stringify(val);
}

const SENSITIVE_KEY_PATTERN =
  /^(authorization|password|new_password|client_secret|api_key|apikey|token|access_token|refresh_token|id_token|secret|cookie|encrypted_.*|key)$/i;

const SECRET_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/c7sp_[A-Za-z0-9]{10,}/g, 'c7sp_[REDACTED]'],
  [/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]'],
  [/calagopus_session=[^;\s]+/gi, 'calagopus_session=[REDACTED]'],
];

export function redactString(input: string): string {
  let out = input;
  for (const [pattern, replacement] of SECRET_VALUE_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[MAX_DEPTH]';
  if (typeof value === 'string') return redactString(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      stack: value.stack ? redactString(value.stack) : undefined,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactValue(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

export class Logger {
  private readonly minLevel: LogLevel;
  private readonly scope?: string;
  private readonly format: LogFormat;

  constructor(options: { level?: LogLevel; scope?: string; format?: LogFormat } = {}) {
    this.minLevel = options.level ?? ((process.env.LOG_LEVEL as LogLevel | undefined) || 'info');
    this.scope = options.scope;
    this.format =
      options.format ?? (process.env.LOG_FORMAT?.toLowerCase() === 'json' ? 'json' : 'pretty');
  }

  child(scope: string): Logger {
    const nextScope = this.scope ? `${this.scope}:${scope}` : scope;
    return new Logger({ level: this.minLevel, scope: nextScope, format: this.format });
  }

  private emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.minLevel]) return;
    const safeMsg = redactString(message);
    const safeMeta = meta ? (redactValue(meta) as Record<string, unknown>) : undefined;

    let line: string;
    if (this.format === 'json') {
      line = JSON.stringify({
        ts: new Date().toISOString(),
        level,
        ...(this.scope ? { scope: this.scope } : {}),
        msg: safeMsg,
        ...(safeMeta ? { meta: safeMeta } : {}),
      });
    } else {
      line = this.formatPretty(level, safeMsg, safeMeta);
    }

    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  private formatPretty(
    level: LogLevel,
    message: string,
    meta?: Record<string, unknown>,
  ): string {
    const color = shouldUseColor();
    const c = (code: string, text: string) => (color ? `${code}${text}${ANSI.reset}` : text);

    const time = c(ANSI.gray, formatTime());
    const badgeText = level.toUpperCase().padEnd(5);
    const badge =
      level === 'error'
        ? c(`${ANSI.bold}${ANSI.red}`, badgeText)
        : level === 'warn'
          ? c(ANSI.yellow, badgeText)
          : level === 'debug'
            ? c(ANSI.magenta, badgeText)
            : c(ANSI.cyan, badgeText);

    const shortScope = this.scope?.startsWith('calagobot:')
      ? this.scope.slice('calagobot:'.length)
      : this.scope;
    const scopeStr = shortScope ? ` ${c(ANSI.dim, `[${shortScope}]`)}` : '';

    let stackBlock = '';
    let metaStr = '';
    if (meta) {
      const pairs: string[] = [];
      for (const [k, v] of Object.entries(meta)) {
        if (v === undefined) continue;
        if (
          (k === 'err' || k === 'error') &&
          v &&
          typeof v === 'object' &&
          'stack' in v &&
          typeof (v as { stack?: unknown }).stack === 'string'
        ) {
          const errObj = v as { message?: string; stack: string };
          pairs.push(`${c(ANSI.gray, `${k}=`)}${c(ANSI.red, formatMetaValue(errObj.message ?? 'Error'))}`);
          stackBlock = `\n${c(ANSI.gray, errObj.stack)}`;
          continue;
        }
        pairs.push(`${c(ANSI.gray, `${k}=`)}${c(ANSI.cyan, formatMetaValue(v))}`);
      }
      if (pairs.length > 0) {
        metaStr = `  ${pairs.join(' ')}`;
      }
    }

    return `${time} ${badge}${scopeStr} ${message}${metaStr}${stackBlock}`;
  }

  debug(msg: string, meta?: Record<string, unknown>): void {
    this.emit('debug', msg, meta);
  }
  info(msg: string, meta?: Record<string, unknown>): void {
    this.emit('info', msg, meta);
  }
  warn(msg: string, meta?: Record<string, unknown>): void {
    this.emit('warn', msg, meta);
  }
  error(msg: string, meta?: Record<string, unknown>): void {
    this.emit('error', msg, meta);
  }
}

export const logger = new Logger({ scope: 'calagobot' });
