/**
 * ANSI terminal parsing, stripping, and Discord ` ```ansi ` normalization utilities.
 *
 * Used both for live Discord Components V2 console viewports (Discord's strict SGR
 * subset + code-block breakout protection) and full truecolor Takumi PNG snapshots.
 */

export interface AnsiSpan {
  text: string;
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  underline?: boolean;
}

export interface AnsiLine {
  raw: string;
  plain: string;
  spans: AnsiSpan[];
}

export interface ConsoleViewportResult {
  ansiBlock: string;
  lineCount: number;
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// Regex patterns for terminal control sequences
// ---------------------------------------------------------------------------

/** Operating System Command sequences: ESC ] ... BEL or ESC ] ... ST (ESC \) */
// eslint-disable-next-line no-control-regex
const OSC_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

/** DCS / SOS / PM / APC string sequences terminated by ST (ESC \) or BEL */
// eslint-disable-next-line no-control-regex
const STRING_ESC_RE = /\x1b[PX^_][^\x1b\x07]*(?:\x1b\\|\x07)/g;

/** Full CSI sequence: ESC [ <params> <intermediates> <final> */
// eslint-disable-next-line no-control-regex
const CSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;

/** Non-SGR CSI sequences (anything whose final byte is NOT 'm') */
// eslint-disable-next-line no-control-regex
const NON_SGR_CSI_RE = /\x1b\[[0-?]*[ -/]*[@-ln-~]/g;

/** Standalone 2-byte or charset-designation ESC sequences (e.g., ESC(B, ESC 7, ESC =) */
// eslint-disable-next-line no-control-regex
const OTHER_ESC_RE = /\x1b(?:[()#%*+\-/][@-~]|[@-Z\\-_])/g;

/** SGR token matcher for streaming parse */
// eslint-disable-next-line no-control-regex
const SGR_TOKEN_RE = /\x1b\[([0-9;:]*)m/g;

/** Raw non-printable control characters to strip (preserving \n, \t, and \x1b when needed) */
// eslint-disable-next-line no-control-regex
const STRAY_CTRL_WITH_ESC_RE = /[\x00-\x08\x0b\x0c\x0e-\x1a\x1c-\x1f\x7f]/g;
// eslint-disable-next-line no-control-regex
const STRAY_CTRL_PLAIN_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

// ---------------------------------------------------------------------------
// Color palettes (16-color, 256-color, truecolor -> hex and -> Discord SGR)
// ---------------------------------------------------------------------------

const ANSI_16_HEX: readonly string[] = [
  '#475569', // 0: black / muted slate (legible on obsidian canvas)
  '#EF4444', // 1: red
  '#10B981', // 2: green
  '#F59E0B', // 3: yellow
  '#3B82F6', // 4: blue
  '#D946EF', // 5: magenta
  '#22D3EE', // 6: cyan
  '#E2E8F0', // 7: white
  '#64748B', // 8: bright black (gray)
  '#F87171', // 9: bright red
  '#34D399', // 10: bright green
  '#FBBF24', // 11: bright yellow
  '#60A5FA', // 12: bright blue
  '#E879F9', // 13: bright magenta
  '#67E8F9', // 14: bright cyan
  '#F8FAFC', // 15: bright white
];

/** RGB anchors for mapping 256-color / 24-bit colors to Discord's 8-color ANSI palette (0..7). */
const DISCORD_BASE_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [64, 68, 75],    // 0 -> 30 / 40 (dark gray)
  [220, 50, 47],   // 1 -> 31 / 41 (red)
  [34, 197, 94],   // 2 -> 32 / 42 (green)
  [234, 179, 8],   // 3 -> 33 / 43 (yellow)
  [59, 130, 246],  // 4 -> 34 / 44 (blue)
  [217, 70, 239],  // 5 -> 35 / 45 (magenta / pink)
  [34, 211, 238],  // 6 -> 36 / 46 (cyan)
  [241, 245, 249], // 7 -> 37 / 47 (white)
];

const CUBE_LEVELS = [0, 95, 135, 175, 215, 255] as const;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number): string => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function ansi256ToRgb(code: number): readonly [number, number, number] {
  const idx = clampByte(code);
  if (idx < 16) {
    const hex = ANSI_16_HEX[idx] ?? '#E2E8F0';
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }
  if (idx <= 231) {
    const n = idx - 16;
    const r = CUBE_LEVELS[Math.floor(n / 36)] ?? 0;
    const g = CUBE_LEVELS[Math.floor((n % 36) / 6)] ?? 0;
    const b = CUBE_LEVELS[n % 6] ?? 0;
    return [r, g, b];
  }
  const gray = 8 + (idx - 232) * 10;
  return [gray, gray, gray];
}

function ansi256ToHex(code: number): string {
  const idx = clampByte(code);
  if (idx < 16) {
    return ANSI_16_HEX[idx] ?? '#E2E8F0';
  }
  const [r, g, b] = ansi256ToRgb(idx);
  return rgbToHex(r, g, b);
}

function nearestDiscordColorIndex(r: number, g: number, b: number): number {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  let bestIdx = 7;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < DISCORD_BASE_RGB.length; i += 1) {
    const entry = DISCORD_BASE_RGB[i];
    if (!entry) continue;
    const dr = cr - entry[0];
    const dg = cg - entry[1];
    const db = cb - entry[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function ansi256ToDiscordIndex(code: number): number {
  const idx = clampByte(code);
  if (idx < 8) return idx;
  if (idx < 16) return idx - 8;
  const [r, g, b] = ansi256ToRgb(idx);
  return nearestDiscordColorIndex(r, g, b);
}

// ---------------------------------------------------------------------------
// Carriage-return overwrite and control-sequence pre-cleaning
// ---------------------------------------------------------------------------

/**
 * Strips non-SGR escape sequences (OSC, DCS/APC, cursor movement, erase-line, etc.)
 * while preserving SGR (`\x1b[...m`) styling sequences.
 */
function stripNonSgrControlSequences(input: string): string {
  return input
    .replace(OSC_RE, '')
    .replace(STRING_ESC_RE, '')
    .replace(NON_SGR_CSI_RE, '')
    .replace(OTHER_ESC_RE, '')
    .replace(STRAY_CTRL_WITH_ESC_RE, '');
}

/**
 * Resolves carriage-return (`\r`) line overwrites while preserving `\r\n` newlines
 * and trailing single `\r` from PTY output.
 */
function resolveCarriageReturns(input: string): string {
  const normalized = input.replace(/\r\n/g, '\n');
  if (!normalized.includes('\r')) {
    return normalized;
  }

  return normalized
    .split('\n')
    .map((line) => {
      if (!line.includes('\r')) return line;
      const trimmedTrailingCr = line.replace(/\r+$/, '');
      if (!trimmedTrailingCr.includes('\r')) return trimmedTrailingCr;

      const segments = trimmedTrailingCr.split('\r');
      // Pick the last segment that contains visible characters (not just empty/ANSI codes).
      for (let i = segments.length - 1; i >= 0; i -= 1) {
        const seg = segments[i] ?? '';
        const visible = seg.replace(CSI_RE, '');
        if (visible.length > 0) {
          return seg;
        }
      }
      return segments[segments.length - 1] ?? '';
    })
    .join('\n');
}

/**
 * Escapes runs of 3+ backticks by inserting zero-width spaces so server output
 * can NEVER break out of a Discord ` ```ansi ` fenced code block.
 */
function escapeTripleBackticks(input: string): string {
  return input.replace(/`{3,}/g, (run) => run.split('').join('\u200b'));
}

// ---------------------------------------------------------------------------
// SGR parameter parsing helpers (supports both `;` and ISO-8613-3 `:` syntax)
// ---------------------------------------------------------------------------

interface ExtendedColorRead {
  kind: '256' | 'rgb';
  code?: number;
  r?: number;
  g?: number;
  b?: number;
  consumed: number;
}

/**
 * Reads an extended color sequence following `38` or `48` in tokenized SGR params.
 * Handles both semicolon-delimited (`38;5;196`, `38;2;255;0;128`) and
 * colon-delimited (`38:5:196`, `38:2::255:0:128`, `38:2:255:0:128`) forms.
 */
function readExtendedColor(
  rawTokens: readonly string[],
  startIndex: number,
): ExtendedColorRead | null {
  const current = rawTokens[startIndex];
  if (!current) return null;

  // Colon-delimited single token: e.g. "38:5:196" or "38:2::255:0:128" or "38:2:255:0:128"
  if (current.includes(':')) {
    const parts = current.split(':');
    const mode = Number.parseInt(parts[1] ?? '', 10);
    if (mode === 5 && parts.length >= 3) {
      const idx = Number.parseInt(parts[2] ?? '', 10);
      if (Number.isFinite(idx)) {
        return { kind: '256', code: clampByte(idx), consumed: 1 };
      }
    } else if (mode === 2) {
      // ISO-8613-3 allows an optional colorspace ID: 38:2:<cs>:r:g:b (6 parts) or 38:2:r:g:b (5 parts)
      const offset = parts.length >= 6 ? 3 : 2;
      const r = Number.parseInt(parts[offset] ?? '', 10);
      const g = Number.parseInt(parts[offset + 1] ?? '', 10);
      const b = Number.parseInt(parts[offset + 2] ?? '', 10);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return {
          kind: 'rgb',
          r: clampByte(r),
          g: clampByte(g),
          b: clampByte(b),
          consumed: 1,
        };
      }
    }
    return { kind: '256', code: 7, consumed: 1 };
  }

  // Semicolon-delimited: look ahead at startIndex + 1 ...
  const modeToken = rawTokens[startIndex + 1];
  const mode = Number.parseInt(modeToken ?? '', 10);
  if (mode === 5) {
    const idx = Number.parseInt(rawTokens[startIndex + 2] ?? '', 10);
    if (Number.isFinite(idx)) {
      return { kind: '256', code: clampByte(idx), consumed: 3 };
    }
    return null;
  }
  if (mode === 2) {
    const r = Number.parseInt(rawTokens[startIndex + 2] ?? '', 10);
    const g = Number.parseInt(rawTokens[startIndex + 3] ?? '', 10);
    const b = Number.parseInt(rawTokens[startIndex + 4] ?? '', 10);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return {
        kind: 'rgb',
        r: clampByte(r),
        g: clampByte(g),
        b: clampByte(b),
        consumed: 5,
      };
    }
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Strips all ANSI CSI, OSC, SGR, DCS/APC escape sequences and carriage-return
 * overwrite artifacts, returning clean plain text.
 */
export function stripAnsi(input: string): string {
  if (!input) return '';
  const withoutOscAndStrings = input.replace(OSC_RE, '').replace(STRING_ESC_RE, '');
  const resolvedCr = resolveCarriageReturns(withoutOscAndStrings);
  return resolvedCr
    .replace(CSI_RE, '')
    .replace(OTHER_ESC_RE, '')
    .replace(STRAY_CTRL_PLAIN_RE, '');
}

interface DiscordAnsiState {
  bold: boolean;
  underline: boolean;
  fg: number | null; // 30..37
  bg: number | null; // 40..47
}

function statesEqual(a: DiscordAnsiState, b: DiscordAnsiState): boolean {
  return a.bold === b.bold && a.underline === b.underline && a.fg === b.fg && a.bg === b.bg;
}

function isDefaultDiscordState(state: DiscordAnsiState): boolean {
  return !state.bold && !state.underline && state.fg === null && state.bg === null;
}

function buildDiscordTransition(prev: DiscordAnsiState, next: DiscordAnsiState): string {
  if (statesEqual(prev, next)) return '';

  if (isDefaultDiscordState(next)) {
    return '\x1b[0m';
  }

  // Discord's ANSI parser does NOT support 22, 24, 39, or 49 individually;
  // whenever any active style/color is cleared, emit a full reset (`0`) followed by remaining codes.
  const needsReset =
    (prev.bold && !next.bold) ||
    (prev.underline && !next.underline) ||
    (prev.fg !== null && next.fg === null) ||
    (prev.bg !== null && next.bg === null);

  const codes: number[] = [];
  if (needsReset) {
    codes.push(0);
    if (next.bold) codes.push(1);
    if (next.underline) codes.push(4);
    if (next.fg !== null) codes.push(next.fg);
    if (next.bg !== null) codes.push(next.bg);
  } else {
    if (!prev.bold && next.bold) codes.push(1);
    if (!prev.underline && next.underline) codes.push(4);
    if (prev.fg !== next.fg && next.fg !== null) codes.push(next.fg);
    if (prev.bg !== next.bg && next.bg !== null) codes.push(next.bg);
  }

  return codes.length > 0 ? `\x1b[${codes.join(';')}m` : '';
}

/**
 * Normalizes arbitrary terminal output for safe display inside a Discord ` ```ansi ` code block:
 * - Strips cursor movement, clear-line/screen, OSC, and carriage-return overwrite artifacts
 * - Maps bright (90-97/100-107), 256-color, and 24-bit truecolor SGR codes down to Discord's
 *   supported SGR subset (`0`, `1`, `4`, `30-37`, `40-47`)
 * - Escapes triple (or more) backticks with zero-width spaces to prevent code-block breakout
 */
export function normalizeForDiscordAnsi(input: string): string {
  if (!input) return '';

  const cleaned = stripNonSgrControlSequences(resolveCarriageReturns(input));

  const state: DiscordAnsiState = {
    bold: false,
    underline: false,
    fg: null,
    bg: null,
  };
  let emittedState: DiscordAnsiState = { ...state };

  let output = '';
  let lastIndex = 0;
  SGR_TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = SGR_TOKEN_RE.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = cleaned.slice(lastIndex, match.index);
      const transition = buildDiscordTransition(emittedState, state);
      if (transition) {
        output += transition;
        emittedState = { ...state };
      }
      output += textChunk;
    }

    const paramStr = match[1] ?? '';
    const tokens = paramStr.length === 0 ? ['0'] : paramStr.split(';');

    for (let i = 0; i < tokens.length; i += 1) {
      const rawToken = tokens[i] ?? '';
      const headNum = rawToken.includes(':')
        ? Number.parseInt(rawToken.split(':')[0] ?? '', 10)
        : rawToken.length === 0
          ? 0
          : Number.parseInt(rawToken, 10);

      if (!Number.isFinite(headNum)) continue;

      if (headNum === 0) {
        state.bold = false;
        state.underline = false;
        state.fg = null;
        state.bg = null;
      } else if (headNum === 1) {
        state.bold = true;
      } else if (headNum === 4) {
        state.underline = true;
      } else if (headNum === 22) {
        state.bold = false;
      } else if (headNum === 24) {
        state.underline = false;
      } else if (headNum >= 30 && headNum <= 37) {
        state.fg = headNum;
      } else if (headNum === 38) {
        const ext = readExtendedColor(tokens, i);
        if (ext) {
          if (ext.kind === '256' && ext.code !== undefined) {
            state.fg = 30 + ansi256ToDiscordIndex(ext.code);
          } else if (ext.kind === 'rgb' && ext.r !== undefined && ext.g !== undefined && ext.b !== undefined) {
            state.fg = 30 + nearestDiscordColorIndex(ext.r, ext.g, ext.b);
          }
          i += ext.consumed - 1;
        }
      } else if (headNum === 39) {
        state.fg = null;
      } else if (headNum >= 40 && headNum <= 47) {
        state.bg = headNum;
      } else if (headNum === 48) {
        const ext = readExtendedColor(tokens, i);
        if (ext) {
          if (ext.kind === '256' && ext.code !== undefined) {
            state.bg = 40 + ansi256ToDiscordIndex(ext.code);
          } else if (ext.kind === 'rgb' && ext.r !== undefined && ext.g !== undefined && ext.b !== undefined) {
            state.bg = 40 + nearestDiscordColorIndex(ext.r, ext.g, ext.b);
          }
          i += ext.consumed - 1;
        }
      } else if (headNum === 49) {
        state.bg = null;
      } else if (headNum >= 90 && headNum <= 97) {
        state.fg = 30 + (headNum - 90);
      } else if (headNum >= 100 && headNum <= 107) {
        state.bg = 40 + (headNum - 100);
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    const trailing = cleaned.slice(lastIndex);
    const transition = buildDiscordTransition(emittedState, state);
    if (transition) {
      output += transition;
      emittedState = { ...state };
    }
    output += trailing;
  } else if (isDefaultDiscordState(state) && !isDefaultDiscordState(emittedState)) {
    // Preserve explicit trailing reset (`\x1b[0m`) when styles were previously emitted.
    output += '\x1b[0m';
  }

  return escapeTripleBackticks(output);
}

interface RichAnsiState {
  fg?: string;
  bg?: string;
  bold: boolean;
  dim: boolean;
  underline: boolean;
}

function makeSpan(text: string, state: RichAnsiState): AnsiSpan {
  const span: AnsiSpan = { text };
  if (state.fg) span.fg = state.fg;
  if (state.bg) span.bg = state.bg;
  if (state.bold) span.bold = true;
  if (state.dim) span.dim = true;
  if (state.underline) span.underline = true;
  return span;
}

function spansShareStyle(a: AnsiSpan, b: AnsiSpan): boolean {
  return (
    a.fg === b.fg &&
    a.bg === b.bg &&
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.dim) === Boolean(b.dim) &&
    Boolean(a.underline) === Boolean(b.underline)
  );
}

/**
 * Parses a single console line with full 16-color, bright (90-97/100-107),
 * 256-color, and 24-bit truecolor SGR support into styled `AnsiSpan[]` with hex colors
 * for high-DPI Takumi PNG console snapshots.
 */
export function parseAnsiLine(input: string): AnsiLine {
  const cleaned = stripNonSgrControlSequences(resolveCarriageReturns(input));
  const state: RichAnsiState = {
    bold: false,
    dim: false,
    underline: false,
  };

  const spans: AnsiSpan[] = [];
  let plain = '';
  let lastIndex = 0;
  SGR_TOKEN_RE.lastIndex = 0;

  const pushText = (text: string): void => {
    if (text.length === 0) return;
    plain += text;
    const nextSpan = makeSpan(text, state);
    const prev = spans[spans.length - 1];
    if (prev && spansShareStyle(prev, nextSpan)) {
      prev.text += text;
    } else {
      spans.push(nextSpan);
    }
  };

  let match: RegExpExecArray | null;
  while ((match = SGR_TOKEN_RE.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      pushText(cleaned.slice(lastIndex, match.index));
    }

    const paramStr = match[1] ?? '';
    const tokens = paramStr.length === 0 ? ['0'] : paramStr.split(';');

    for (let i = 0; i < tokens.length; i += 1) {
      const rawToken = tokens[i] ?? '';
      const headNum = rawToken.includes(':')
        ? Number.parseInt(rawToken.split(':')[0] ?? '', 10)
        : rawToken.length === 0
          ? 0
          : Number.parseInt(rawToken, 10);

      if (!Number.isFinite(headNum)) continue;

      if (headNum === 0) {
        state.fg = undefined;
        state.bg = undefined;
        state.bold = false;
        state.dim = false;
        state.underline = false;
      } else if (headNum === 1) {
        state.bold = true;
      } else if (headNum === 2) {
        state.dim = true;
      } else if (headNum === 4) {
        state.underline = true;
      } else if (headNum === 22) {
        state.bold = false;
        state.dim = false;
      } else if (headNum === 24) {
        state.underline = false;
      } else if (headNum >= 30 && headNum <= 37) {
        state.fg = ANSI_16_HEX[headNum - 30];
      } else if (headNum === 38) {
        const ext = readExtendedColor(tokens, i);
        if (ext) {
          if (ext.kind === '256' && ext.code !== undefined) {
            state.fg = ansi256ToHex(ext.code);
          } else if (ext.kind === 'rgb' && ext.r !== undefined && ext.g !== undefined && ext.b !== undefined) {
            state.fg = rgbToHex(ext.r, ext.g, ext.b);
          }
          i += ext.consumed - 1;
        }
      } else if (headNum === 39) {
        state.fg = undefined;
      } else if (headNum >= 40 && headNum <= 47) {
        state.bg = ANSI_16_HEX[headNum - 40];
      } else if (headNum === 48) {
        const ext = readExtendedColor(tokens, i);
        if (ext) {
          if (ext.kind === '256' && ext.code !== undefined) {
            state.bg = ansi256ToHex(ext.code);
          } else if (ext.kind === 'rgb' && ext.r !== undefined && ext.g !== undefined && ext.b !== undefined) {
            state.bg = rgbToHex(ext.r, ext.g, ext.b);
          }
          i += ext.consumed - 1;
        }
      } else if (headNum === 49) {
        state.bg = undefined;
      } else if (headNum >= 90 && headNum <= 97) {
        state.fg = ANSI_16_HEX[8 + (headNum - 90)];
      } else if (headNum >= 100 && headNum <= 107) {
        state.bg = ANSI_16_HEX[8 + (headNum - 100)];
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    pushText(cleaned.slice(lastIndex));
  }

  return { raw: input, plain, spans };
}

/**
 * Truncates a Discord-normalized ANSI string to at most `budget` characters
 * without slicing through the middle of an `\x1b[...m` sequence.
 */
function truncateAnsiLineSafely(normalizedLine: string, budget: number): string {
  if (budget <= 0) return '';
  if (normalizedLine.length <= budget) return normalizedLine;

  const ellipsis = '…';
  if (budget <= 1) return ellipsis.slice(0, budget);

  // Reserve room for ellipsis and potential trailing reset (`\x1b[0m` = 4 chars).
  const hasAnsi = normalizedLine.includes('\x1b[');
  const suffix = hasAnsi ? '\x1b[0m…' : ellipsis;
  const targetLen = budget - suffix.length;
  if (targetLen <= 0) {
    return escapeTripleBackticks(stripAnsi(normalizedLine)).slice(0, budget - 1) + ellipsis;
  }

  let cut = 0;
  let i = 0;
  while (i < normalizedLine.length) {
    if (normalizedLine[i] === '\x1b' && normalizedLine[i + 1] === '[') {
      const mIdx = normalizedLine.indexOf('m', i + 2);
      if (mIdx !== -1 && mIdx + 1 <= targetLen) {
        i = mIdx + 1;
        cut = i;
        continue;
      }
      break;
    }
    if (i + 1 > targetLen) break;
    i += 1;
    cut = i;
  }

  return normalizedLine.slice(0, cut) + suffix;
}

function ensureLineReset(normalizedLine: string): string {
  if (!normalizedLine.includes('\x1b[')) return normalizedLine;
  if (normalizedLine.endsWith('\x1b[0m')) return normalizedLine;
  return `${normalizedLine}\x1b[0m`;
}

/**
 * Formats the tail of a console line buffer into a Discord ` ```ansi ` code block
 * strictly bounded within `maxChars` (default 2,600, safely under Discord's 4,000-char
 * Components V2 text display budget).
 */
export function formatConsoleViewport(
  lines: readonly string[],
  maxChars = 2600,
): ConsoleViewportResult {
  const prefix = '```ansi\n';
  const suffix = '\n```';
  const wrapperLen = prefix.length + suffix.length;
  const innerBudget = Math.max(0, maxChars - wrapperLen);

  if (lines.length === 0) {
    return {
      ansiBlock: `${prefix}${suffix}`,
      lineCount: 0,
      truncated: false,
    };
  }

  const selected: string[] = [];
  let usedChars = 0;
  let truncated = false;

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const rawLine = lines[i] ?? '';
    const normalized = ensureLineReset(normalizeForDiscordAnsi(rawLine));
    const sepLen = selected.length > 0 ? 1 : 0;

    if (usedChars + sepLen + normalized.length <= innerBudget) {
      selected.push(normalized);
      usedChars += sepLen + normalized.length;
    } else {
      truncated = true;
      if (selected.length === 0 && innerBudget > 0) {
        // Even the single newest line exceeds budget — fit a safe truncated version of it.
        const fitted = truncateAnsiLineSafely(normalized, innerBudget);
        selected.push(fitted);
      }
      break;
    }
  }

  selected.reverse();
  const body = selected.join('\n');

  return {
    ansiBlock: `${prefix}${body}${suffix}`,
    lineCount: selected.length,
    truncated,
  };
}
