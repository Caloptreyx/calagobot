import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Locale } from 'discord.js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DISCORD_DESCRIPTION_MAX_LENGTH,
  DISCORD_NAME_MAX_LENGTH,
  buildDiscordLocalizations,
  truncateForDiscord,
} from '../src/i18n/discord-localizations.js';
import { enCatalog, type TranslationKey } from '../src/i18n/en-catalog.js';
import {
  LOCALE_BY_CODE,
  SUPPORTED_LOCALES,
  clearCatalogCache,
  getLocalesDirectory,
  getTranslator,
  hasCatalogOnDisk,
  interpolate,
  isRtlLocale,
  isSupportedLocale,
  loadCatalog,
  mapDiscordLocale,
  normalizeLocaleCode,
  resolveLocale,
  t,
} from '../src/i18n/index.js';

const EXPECTED_LOCALE_COUNT = 37;
const EXPECTED_KEY_COUNT = 261;
const PLACEHOLDER_REGEX = /\{([a-zA-Z0-9_]+)\}/g;
const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

function readLocaleJson(code: string): Record<string, unknown> {
  const filePath = join(getLocalesDirectory(), `${code}.json`);
  const raw = readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as Record<string, unknown>;
}

function extractPlaceholders(text: string): string[] {
  const matches: string[] = [];
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    const token = match[1];
    if (token !== undefined) {
      matches.push(token);
    }
  }
  return matches.sort();
}

afterEach(() => {
  clearCatalogCache();
});

describe('i18n catalogs on disk', () => {
  const enDisk = readLocaleJson('en');
  const enKeys = Object.keys(enDisk).sort();

  it(`registers all ${EXPECTED_LOCALE_COUNT} supported locales with unique codes`, () => {
    expect(SUPPORTED_LOCALES).toHaveLength(EXPECTED_LOCALE_COUNT);

    const uniqueCodes = new Set(SUPPORTED_LOCALES.map((l) => l.code));
    expect(uniqueCodes.size).toBe(EXPECTED_LOCALE_COUNT);

    for (const meta of SUPPORTED_LOCALES) {
      expect(LOCALE_BY_CODE[meta.code]).toBe(meta);
      expect(meta.englishName.trim().length).toBeGreaterThan(0);
      expect(meta.nativeName.trim().length).toBeGreaterThan(0);
    }
  });

  it(`matches locales/en.json with src/i18n/en-catalog.ts 100% (${EXPECTED_KEY_COUNT} keys)`, () => {
    expect(enKeys).toHaveLength(EXPECTED_KEY_COUNT);
    expect(Object.keys(enCatalog)).toHaveLength(EXPECTED_KEY_COUNT);
    expect(enDisk).toEqual(enCatalog);
  });

  it(`has all ${EXPECTED_LOCALE_COUNT} locale JSON files present on disk`, () => {
    const missingFiles: string[] = [];

    for (const meta of SUPPORTED_LOCALES) {
      const filePath = join(getLocalesDirectory(), `${meta.code}.json`);
      if (!existsSync(filePath) || !hasCatalogOnDisk(meta.code)) {
        missingFiles.push(meta.code);
      }
    }

    expect(missingFiles).toEqual([]);
  });

  it(`verifies every locale file has the exact same ${EXPECTED_KEY_COUNT} non-empty keys as locales/en.json`, () => {
    for (const meta of SUPPORTED_LOCALES) {
      const parsed = readLocaleJson(meta.code);
      expect(parsed && typeof parsed === 'object' && !Array.isArray(parsed)).toBe(true);

      const keys = Object.keys(parsed).sort();
      const missing = enKeys.filter((k) => !Object.prototype.hasOwnProperty.call(parsed, k));
      const extra = keys.filter((k) => !Object.prototype.hasOwnProperty.call(enDisk, k));

      expect(missing, `[${meta.code}] missing keys`).toEqual([]);
      expect(extra, `[${meta.code}] extra keys`).toEqual([]);
      expect(keys, `[${meta.code}] key count`).toHaveLength(EXPECTED_KEY_COUNT);

      for (const key of enKeys) {
        const value = parsed[key];
        expect(typeof value, `[${meta.code}] ${key} should be a string`).toBe('string');
        expect((value as string).trim().length, `[${meta.code}] ${key} should be non-empty`).toBeGreaterThan(0);
      }
    }
  });

  it('verifies every {placeholder} matches locales/en.json 100% across all 37 locale files', () => {
    for (const meta of SUPPORTED_LOCALES) {
      const parsed = readLocaleJson(meta.code) as Record<string, string>;

      for (const key of enKeys) {
        const expectedPlaceholders = extractPlaceholders(enDisk[key] as string);
        const actualPlaceholders = extractPlaceholders(parsed[key] ?? '');

        expect(
          actualPlaceholders,
          `[${meta.code}] placeholder mismatch on key "${key}"`,
        ).toEqual(expectedPlaceholders);
      }
    }
  });

  it('guarantees locales/hi-Latn.json contains ZERO Devanagari Unicode characters ([\\u0900-\\u097F])', () => {
    const raw = readFileSync(join(getLocalesDirectory(), 'hi-Latn.json'), 'utf8');
    expect(DEVANAGARI_REGEX.test(raw)).toBe(false);

    const parsed = readLocaleJson('hi-Latn') as Record<string, string>;
    for (const [key, value] of Object.entries(parsed)) {
      expect(DEVANAGARI_REGEX.test(value), `Devanagari found in hi-Latn key "${key}"`).toBe(false);
    }
  });
});

describe('locale helpers and routing', () => {
  it('maps Discord locales accurately, including hi -> hi-Latn', () => {
    expect(mapDiscordLocale('hi')).toBe('hi-Latn');
    expect(mapDiscordLocale(Locale.Hindi)).toBe('hi-Latn');
    expect(mapDiscordLocale('hi-IN')).toBe('hi-Latn');
    expect(mapDiscordLocale('en-US')).toBe('en');
    expect(mapDiscordLocale('en-GB')).toBe('en');
    expect(mapDiscordLocale('zh-TW')).toBe('zh-TW');
    expect(mapDiscordLocale('zh_TW')).toBe('zh-TW');
    expect(mapDiscordLocale('pt-BR')).toBe('pt-BR');
    expect(mapDiscordLocale('es-419')).toBe('es-ES');
    expect(mapDiscordLocale('ja')).toBe('ja');
    expect(mapDiscordLocale('th')).toBe('th');
    expect(mapDiscordLocale('vi')).toBe('vi');
    expect(mapDiscordLocale('ar-SA')).toBe('ar');
    expect(mapDiscordLocale('ga')).toBe('ga-IE');
    expect(mapDiscordLocale('la')).toBe('la-LA');
    expect(mapDiscordLocale('nb-NO')).toBe('no');
    expect(mapDiscordLocale('nn')).toBe('no');
    expect(mapDiscordLocale('unknown-XX')).toBeNull();
    expect(mapDiscordLocale('')).toBeNull();
    expect(mapDiscordLocale(null)).toBeNull();
    expect(mapDiscordLocale(undefined)).toBeNull();
  });

  it('detects RTL locales properly (ar === true, all others === false)', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('AR')).toBe(true);
    expect(isRtlLocale(' ar ')).toBe(true);

    for (const meta of SUPPORTED_LOCALES) {
      expect(isRtlLocale(meta.code)).toBe(meta.code === 'ar');
    }

    expect(isRtlLocale('xx')).toBe(false);
    expect(isRtlLocale(null)).toBe(false);
    expect(isRtlLocale(undefined)).toBe(false);
  });

  it('normalizes and validates locale codes', () => {
    expect(isSupportedLocale('zh-TW')).toBe(true);
    expect(isSupportedLocale('hi-Latn')).toBe(true);
    expect(isSupportedLocale('ga-IE')).toBe(true);
    expect(isSupportedLocale('la-LA')).toBe(true);
    expect(isSupportedLocale('zh-tw')).toBe(false);
    expect(isSupportedLocale(null)).toBe(false);

    expect(normalizeLocaleCode('zh-tw')).toBe('zh-TW');
    expect(normalizeLocaleCode('  HI-LATN  ')).toBe('hi-Latn');
    expect(normalizeLocaleCode('GA-ie')).toBe('ga-IE');
    expect(normalizeLocaleCode('  ')).toBeNull();
    expect(normalizeLocaleCode('invalid')).toBeNull();
  });

  it('follows the resolveLocale priority chain: userLocale > discordLocale > guildLocale > defaultLocale > en', () => {
    expect(
      resolveLocale({
        userLocale: 'ja',
        discordLocale: 'fr',
        guildLocale: 'de',
        defaultLocale: 'th',
      }),
    ).toBe('ja');

    expect(
      resolveLocale({
        userLocale: null,
        discordLocale: 'hi',
        guildLocale: 'de',
        defaultLocale: 'th',
      }),
    ).toBe('hi-Latn');

    expect(
      resolveLocale({
        userLocale: 'invalid-locale',
        discordLocale: 'unknown',
        guildLocale: 'ar',
        defaultLocale: 'th',
      }),
    ).toBe('ar');

    expect(
      resolveLocale({
        userLocale: undefined,
        discordLocale: null,
        guildLocale: 'nope',
        defaultLocale: 'zh-TW',
      }),
    ).toBe('zh-TW');

    expect(
      resolveLocale({
        userLocale: null,
        discordLocale: null,
        guildLocale: null,
        defaultLocale: null,
      }),
    ).toBe('en');

    expect(resolveLocale({})).toBe('en');
  });
});

describe('translation rendering, interpolation, and fallback', () => {
  it('interpolates parameters and preserves missing placeholders', () => {
    expect(interpolate('Page {page} of {total}', { page: 2, total: 9 })).toBe('Page 2 of 9');
    expect(interpolate('Page {page} of {total}', { page: 2 })).toBe('Page 2 of {total}');
    expect(interpolate('No params here')).toBe('No params here');
  });

  it('translates localized strings with parameter interpolation via t() and getTranslator()', () => {
    expect(t('en', 'common.pageOf', { page: 3, total: 10 })).toBe('Page 3 of 10');
    expect(t('zh-TW', 'common.pageOf', { page: 3, total: 10 })).toBe('第 3 頁，共 10 頁');
    expect(t('ja', 'common.pageOf', { page: 3, total: 10 })).toBe('3 / 10 ページ');
    expect(t('ar', 'common.pageOf', { page: 3, total: 10 })).toBe('صفحة 3 من 10');

    const ar = getTranslator('ar');
    expect(ar.locale).toBe('ar');
    expect(ar.rtl).toBe(true);
    expect(ar.metadata.nativeName).toBe('العربية');
    expect(ar('common.cancel')).toBe(ar.t('common.cancel'));
    expect(ar('common.apiError', { status: 404, message: 'Not Found' })).toContain('404');
    expect(ar('common.apiError', { status: 404, message: 'Not Found' })).toContain('Not Found');
  });

  it('falls back cleanly when a key does not exist in any catalog', () => {
    const missingKey = 'nonexistent.testKey';
    expect(t('en', missingKey)).toBe(missingKey);
    expect(t('ja', missingKey)).toBe(missingKey);
    expect(t('ar', 'missing.{code}', { code: 42 })).toBe('missing.42');
  });

  it('loads catalogs with caching and reloads cleanly after clearCatalogCache()', () => {
    const first = loadCatalog('ja');
    const second = loadCatalog('ja');
    expect(second).toBe(first);

    clearCatalogCache();
    const third = loadCatalog('ja');
    expect(third).not.toBe(first);
    expect(third).toEqual(first);
  });
});

describe('Discord command localizations', () => {
  it('truncates strings safely to Discord max lengths', () => {
    expect(truncateForDiscord('hello   world', 50)).toBe('hello world');
    expect(truncateForDiscord('abcdef', 6)).toBe('abcdef');
    expect(truncateForDiscord('abcdef', 5)).toBe('abcd…');
    expect(truncateForDiscord('abcdef', 1)).toBe('a');
    expect(truncateForDiscord('abcdef', 0)).toBe('');
    expect(truncateForDiscord('abcdef', -3)).toBe('');
  });

  it('builds Discord localizations including hi -> hi-Latn and complies with max-length limits', () => {
    const expectedDiscordLocales = SUPPORTED_LOCALES.flatMap((m) => [...m.discordLocales]);
    const brandTaglineLocs = buildDiscordLocalizations('brand.tagline');

    for (const discordLoc of expectedDiscordLocales) {
      const value = brandTaglineLocs[discordLoc];
      expect(value, `missing Discord localization for ${discordLoc}`).toBeDefined();
      expect((value ?? '').length).toBeGreaterThan(0);
      expect((value ?? '').length).toBeLessThanOrEqual(DISCORD_DESCRIPTION_MAX_LENGTH);
    }

    // Discord Hindi locale must receive Romanized Hinglish with zero Devanagari
    expect(brandTaglineLocs[Locale.Hindi]).toBeDefined();
    expect(DEVANAGARI_REGEX.test(brandTaglineLocs[Locale.Hindi] ?? '')).toBe(false);
    expect(brandTaglineLocs[Locale.ChineseTW]).toBe(t('zh-TW', 'brand.tagline'));
    expect(brandTaglineLocs[Locale.Japanese]).toBe(t('ja', 'brand.tagline'));
    expect(brandTaglineLocs[Locale.Thai]).toBe(t('th', 'brand.tagline'));
    expect(brandTaglineLocs[Locale.Vietnamese]).toBe(t('vi', 'brand.tagline'));
  });

  it('enforces DISCORD_DESCRIPTION_MAX_LENGTH and DISCORD_NAME_MAX_LENGTH across all 253 keys', () => {
    const keys = Object.keys(enCatalog) as TranslationKey[];

    for (const key of keys) {
      const descMap = buildDiscordLocalizations(key, DISCORD_DESCRIPTION_MAX_LENGTH);
      for (const [loc, val] of Object.entries(descMap)) {
        expect(
          val.length,
          `description localization for ${key} (${loc}) exceeded ${DISCORD_DESCRIPTION_MAX_LENGTH} chars`,
        ).toBeLessThanOrEqual(DISCORD_DESCRIPTION_MAX_LENGTH);
      }

      const nameMap = buildDiscordLocalizations(key, DISCORD_NAME_MAX_LENGTH);
      for (const [loc, val] of Object.entries(nameMap)) {
        expect(
          val.length,
          `name localization for ${key} (${loc}) exceeded ${DISCORD_NAME_MAX_LENGTH} chars`,
        ).toBeLessThanOrEqual(DISCORD_NAME_MAX_LENGTH);
      }
    }
  });
});
