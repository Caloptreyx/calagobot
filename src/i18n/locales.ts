import { Locale } from 'discord.js';

const RAW_LOCALES = [
  {
    code: 'en',
    englishName: 'English',
    nativeName: 'English',
    rtl: false,
    discordLocales: [Locale.EnglishUS, Locale.EnglishGB] as readonly Locale[],
  },
  {
    code: 'hi-Latn',
    englishName: 'Hinglish',
    nativeName: 'Hinglish',
    rtl: false,
    discordLocales: [Locale.Hindi] as readonly Locale[],
  },
  {
    code: 'af',
    englishName: 'Afrikaans',
    nativeName: 'Afrikaans',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'ar',
    englishName: 'Arabic',
    nativeName: 'العربية',
    rtl: true,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'bg',
    englishName: 'Bulgarian',
    nativeName: 'Български',
    rtl: false,
    discordLocales: [Locale.Bulgarian] as readonly Locale[],
  },
  {
    code: 'zh-TW',
    englishName: 'Chinese Traditional',
    nativeName: '繁體中文',
    rtl: false,
    discordLocales: [Locale.ChineseTW] as readonly Locale[],
  },
  {
    code: 'hr',
    englishName: 'Croatian',
    nativeName: 'Hrvatski',
    rtl: false,
    discordLocales: [Locale.Croatian] as readonly Locale[],
  },
  {
    code: 'cs',
    englishName: 'Czech',
    nativeName: 'Čeština',
    rtl: false,
    discordLocales: [Locale.Czech] as readonly Locale[],
  },
  {
    code: 'da',
    englishName: 'Danish',
    nativeName: 'Dansk',
    rtl: false,
    discordLocales: [Locale.Danish] as readonly Locale[],
  },
  {
    code: 'nl',
    englishName: 'Dutch',
    nativeName: 'Nederlands',
    rtl: false,
    discordLocales: [Locale.Dutch] as readonly Locale[],
  },
  {
    code: 'nl-BE',
    englishName: 'Dutch, Belgium',
    nativeName: 'Nederlands (België)',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'fi',
    englishName: 'Finnish',
    nativeName: 'Suomi',
    rtl: false,
    discordLocales: [Locale.Finnish] as readonly Locale[],
  },
  {
    code: 'fr',
    englishName: 'French',
    nativeName: 'Français',
    rtl: false,
    discordLocales: [Locale.French] as readonly Locale[],
  },
  {
    code: 'de',
    englishName: 'German',
    nativeName: 'Deutsch',
    rtl: false,
    discordLocales: [Locale.German] as readonly Locale[],
  },
  {
    code: 'el',
    englishName: 'Greek',
    nativeName: 'Ελληνικά',
    rtl: false,
    discordLocales: [Locale.Greek] as readonly Locale[],
  },
  {
    code: 'hu',
    englishName: 'Hungarian',
    nativeName: 'Magyar',
    rtl: false,
    discordLocales: [Locale.Hungarian] as readonly Locale[],
  },
  {
    code: 'is',
    englishName: 'Icelandic',
    nativeName: 'Íslenska',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'ga-IE',
    englishName: 'Irish',
    nativeName: 'Gaeilge',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'it',
    englishName: 'Italian',
    nativeName: 'Italiano',
    rtl: false,
    discordLocales: [Locale.Italian] as readonly Locale[],
  },
  {
    code: 'ja',
    englishName: 'Japanese',
    nativeName: '日本語',
    rtl: false,
    discordLocales: [Locale.Japanese] as readonly Locale[],
  },
  {
    code: 'la-LA',
    englishName: 'Latin',
    nativeName: 'Latina',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'lv',
    englishName: 'Latvian',
    nativeName: 'Latviešu',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'no',
    englishName: 'Norwegian',
    nativeName: 'Norsk',
    rtl: false,
    discordLocales: [Locale.Norwegian] as readonly Locale[],
  },
  {
    code: 'en-PT',
    englishName: 'Pirate English',
    nativeName: 'Pirate English',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'pl',
    englishName: 'Polish',
    nativeName: 'Polski',
    rtl: false,
    discordLocales: [Locale.Polish] as readonly Locale[],
  },
  {
    code: 'pt-PT',
    englishName: 'Portuguese',
    nativeName: 'Português (Portugal)',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'pt-BR',
    englishName: 'Portuguese, Brazilian',
    nativeName: 'Português (Brasil)',
    rtl: false,
    discordLocales: [Locale.PortugueseBR] as readonly Locale[],
  },
  {
    code: 'ro',
    englishName: 'Romanian',
    nativeName: 'Română',
    rtl: false,
    discordLocales: [Locale.Romanian] as readonly Locale[],
  },
  {
    code: 'ru',
    englishName: 'Russian',
    nativeName: 'Русский',
    rtl: false,
    discordLocales: [Locale.Russian] as readonly Locale[],
  },
  {
    code: 'sk',
    englishName: 'Slovak',
    nativeName: 'Slovenčina',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'sl',
    englishName: 'Slovenian',
    nativeName: 'Slovenščina',
    rtl: false,
    discordLocales: [] as readonly Locale[],
  },
  {
    code: 'es-ES',
    englishName: 'Spanish',
    nativeName: 'Español',
    rtl: false,
    discordLocales: [Locale.SpanishES, Locale.SpanishLATAM] as readonly Locale[],
  },
  {
    code: 'sv-SE',
    englishName: 'Swedish',
    nativeName: 'Svenska',
    rtl: false,
    discordLocales: [Locale.Swedish] as readonly Locale[],
  },
  {
    code: 'th',
    englishName: 'Thai',
    nativeName: 'ไทย',
    rtl: false,
    discordLocales: [Locale.Thai] as readonly Locale[],
  },
  {
    code: 'tr',
    englishName: 'Turkish',
    nativeName: 'Türkçe',
    rtl: false,
    discordLocales: [Locale.Turkish] as readonly Locale[],
  },
  {
    code: 'uk',
    englishName: 'Ukrainian',
    nativeName: 'Українська',
    rtl: false,
    discordLocales: [Locale.Ukrainian] as readonly Locale[],
  },
  {
    code: 'vi',
    englishName: 'Vietnamese',
    nativeName: 'Tiếng Việt',
    rtl: false,
    discordLocales: [Locale.Vietnamese] as readonly Locale[],
  },
] as const;

export type LocaleCode = (typeof RAW_LOCALES)[number]['code'];

export interface LocaleMetadata {
  readonly code: LocaleCode;
  readonly englishName: string;
  readonly nativeName: string;
  readonly rtl: boolean;
  readonly discordLocales: readonly Locale[];
}

export const SUPPORTED_LOCALES: readonly LocaleMetadata[] = RAW_LOCALES;

const byCodeMutable = {} as Record<LocaleCode, LocaleMetadata>;
const codeByLower = new Map<string, LocaleCode>();
const discordToLocale = new Map<string, LocaleCode>();

for (const meta of SUPPORTED_LOCALES) {
  byCodeMutable[meta.code] = meta;
  codeByLower.set(meta.code.toLowerCase(), meta.code);
  for (const discordLoc of meta.discordLocales) {
    discordToLocale.set(discordLoc.toLowerCase(), meta.code);
  }
}

export const LOCALE_BY_CODE: Readonly<Record<LocaleCode, LocaleMetadata>> = byCodeMutable;

const BASE_LANGUAGE_FALLBACKS: Readonly<Record<string, LocaleCode>> = {
  en: 'en',
  hi: 'hi-Latn',
  af: 'af',
  ar: 'ar',
  bg: 'bg',
  hr: 'hr',
  cs: 'cs',
  da: 'da',
  nl: 'nl',
  fi: 'fi',
  fr: 'fr',
  de: 'de',
  el: 'el',
  hu: 'hu',
  is: 'is',
  ga: 'ga-IE',
  it: 'it',
  ja: 'ja',
  la: 'la-LA',
  lv: 'lv',
  no: 'no',
  nb: 'no',
  nn: 'no',
  pl: 'pl',
  pt: 'pt-PT',
  ro: 'ro',
  ru: 'ru',
  sk: 'sk',
  sl: 'sl',
  es: 'es-ES',
  sv: 'sv-SE',
  th: 'th',
  tr: 'tr',
  uk: 'uk',
  vi: 'vi',
};

export function isSupportedLocale(code: string | null | undefined): code is LocaleCode {
  if (!code) return false;
  return Object.prototype.hasOwnProperty.call(LOCALE_BY_CODE, code);
}

export function normalizeLocaleCode(code: string | null | undefined): LocaleCode | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  if (isSupportedLocale(trimmed)) return trimmed;
  return codeByLower.get(trimmed.toLowerCase()) ?? null;
}

export function isRtlLocale(code: string | null | undefined): boolean {
  const normalized = normalizeLocaleCode(code);
  if (!normalized) return false;
  return LOCALE_BY_CODE[normalized].rtl;
}

export function mapDiscordLocale(discordLocale: string | null | undefined): LocaleCode | null {
  if (!discordLocale) return null;
  const cleaned = discordLocale.trim().replace(/_/g, '-');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  const exactDiscord = discordToLocale.get(lower);
  if (exactDiscord) return exactDiscord;

  const exactCode = codeByLower.get(lower);
  if (exactCode) return exactCode;

  const base = lower.split('-')[0];
  if (base) {
    const fallback = BASE_LANGUAGE_FALLBACKS[base];
    if (fallback) return fallback;
  }

  return null;
}
