import type { Locale } from 'discord.js';
import {
  SUPPORTED_LOCALES,
  interpolate,
  loadCatalog,
  type TranslationKey,
  type TranslationParams,
} from './index.js';

export const DISCORD_DESCRIPTION_MAX_LENGTH = 100;
export const DISCORD_NAME_MAX_LENGTH = 32;

export function truncateForDiscord(text: string, maxLen: number): string {
  if (maxLen <= 0) return '';
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  if (maxLen === 1) return cleaned.slice(0, 1);
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Builds a Discord `LocalizationMap` (`Partial<Record<Locale, string>>`) for a translation key
 * across all Discord-supported locales that have a loaded translation in our catalogs.
 *
 * Notably maps Discord's `hi` locale to Calagobot's `hi-Latn` (Hinglish) catalog so Hindi
 * Discord users automatically receive readable Romanized Hinglish command metadata.
 */
export function buildDiscordLocalizations(
  key: TranslationKey,
  maxLen: number = DISCORD_DESCRIPTION_MAX_LENGTH,
  params?: TranslationParams,
): Partial<Record<Locale, string>> {
  const localizations: Partial<Record<Locale, string>> = {};

  for (const meta of SUPPORTED_LOCALES) {
    if (meta.discordLocales.length === 0) continue;

    const catalog = loadCatalog(meta.code);
    const raw = catalog[key];
    if (!raw) continue;

    const rendered = truncateForDiscord(interpolate(raw, params), maxLen);
    if (!rendered) continue;

    for (const discordLocale of meta.discordLocales) {
      localizations[discordLocale] = rendered;
    }
  }

  return localizations;
}
