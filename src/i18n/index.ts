import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enCatalog, type TranslationKey } from './en-catalog.js';
import {
  LOCALE_BY_CODE,
  SUPPORTED_LOCALES,
  isRtlLocale,
  isSupportedLocale,
  mapDiscordLocale,
  normalizeLocaleCode,
  type LocaleCode,
  type LocaleMetadata,
} from './locales.js';

export type { LocaleCode, LocaleMetadata, TranslationKey };
export {
  LOCALE_BY_CODE,
  SUPPORTED_LOCALES,
  isRtlLocale,
  isSupportedLocale,
  mapDiscordLocale,
  normalizeLocaleCode,
};

export type TranslationParams = Record<string, string | number>;
export type TranslationCatalog = Record<string, string>;

export interface ResolveLocaleOptions {
  userLocale?: string | null;
  discordLocale?: string | null;
  guildLocale?: string | null;
  defaultLocale?: string | null;
}

export type Translator = ((key: TranslationKey | string, params?: TranslationParams) => string) & {
  readonly t: (key: TranslationKey | string, params?: TranslationParams) => string;
  readonly locale: LocaleCode;
  readonly rtl: boolean;
  readonly metadata: LocaleMetadata;
};

const LOCALES_DIR = fileURLToPath(new URL('../../locales/', import.meta.url));
const PLACEHOLDER_REGEX = /\{([a-zA-Z0-9_]+)\}/g;

const catalogCache = new Map<LocaleCode, TranslationCatalog>();

function parseCatalogFile(filePath: string): TranslationCatalog | null {
  if (!existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const result: TranslationCatalog = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return null;
  }
}

export function getLocalesDirectory(): string {
  return LOCALES_DIR;
}

export function hasCatalogOnDisk(locale: LocaleCode): boolean {
  return existsSync(join(LOCALES_DIR, `${locale}.json`));
}

export function loadCatalog(locale: LocaleCode): TranslationCatalog {
  const cached = catalogCache.get(locale);
  if (cached) return cached;

  const filePath = join(LOCALES_DIR, `${locale}.json`);
  const loaded = parseCatalogFile(filePath);

  if (locale === 'en') {
    const merged: TranslationCatalog = loaded ? { ...enCatalog, ...loaded } : { ...enCatalog };
    catalogCache.set('en', merged);
    return merged;
  }

  const resolved: TranslationCatalog = loaded ?? {};
  catalogCache.set(locale, resolved);
  return resolved;
}

export function clearCatalogCache(): void {
  catalogCache.clear();
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_REGEX, (match, name: string) => {
    const value = params[name];
    return value !== undefined ? String(value) : match;
  });
}

export function t(
  locale: LocaleCode,
  key: TranslationKey | string,
  params?: TranslationParams,
): string {
  const catalog = loadCatalog(locale);
  const direct = catalog[key];
  if (direct !== undefined) {
    return interpolate(direct, params);
  }

  if (locale !== 'en') {
    const enDisk = loadCatalog('en');
    const enVal = enDisk[key];
    if (enVal !== undefined) {
      return interpolate(enVal, params);
    }
  }

  const fallback = (enCatalog as Record<string, string>)[key];
  return interpolate(fallback ?? key, params);
}

function tryResolveCandidate(value: string | null | undefined): LocaleCode | null {
  if (!value) return null;
  const exact = normalizeLocaleCode(value);
  if (exact) return exact;
  return mapDiscordLocale(value);
}

export function resolveLocale(opts: ResolveLocaleOptions): LocaleCode {
  const fromUser = tryResolveCandidate(opts.userLocale);
  if (fromUser) return fromUser;

  const fromDiscord = mapDiscordLocale(opts.discordLocale);
  if (fromDiscord) return fromDiscord;

  const fromGuild = tryResolveCandidate(opts.guildLocale);
  if (fromGuild) return fromGuild;

  const fromDefault = tryResolveCandidate(opts.defaultLocale);
  if (fromDefault) return fromDefault;

  return 'en';
}

export function getTranslator(locale: LocaleCode): Translator {
  const resolved: LocaleCode = isSupportedLocale(locale) ? locale : 'en';
  const fn = (key: TranslationKey | string, params?: TranslationParams): string =>
    t(resolved, key, params);

  return Object.assign(fn, {
    t: fn,
    locale: resolved,
    rtl: isRtlLocale(resolved),
    metadata: LOCALE_BY_CODE[resolved],
  });
}
