import { BRANDING } from '../config/branding.js';
import type { ServerState } from '../calagopus/types.js';

export const THEME = {
  // Neutral dark telemetry surfaces
  canvas: '#101214',
  surface: '#171A1E',
  surfaceElevated: '#1F2328',
  surfaceInset: '#0C0E10',
  surfaceTerminal: '#0B0D0F',

  // Minimal hairline borders
  border: '#262B31',
  borderSubtle: '#1D2126',
  borderHighlight: '#333A42',
  borderCyan: 'rgba(79, 179, 166, 0.32)',

  // Restrained teal primary accent + meaningful semantic states
  cyan: '#4FB3A6',
  cyanSoft: 'rgba(79, 179, 166, 0.14)',
  cyanMuted: '#2F8D82',

  emerald: '#22C55E',
  emeraldSoft: 'rgba(34, 197, 94, 0.12)',

  amber: '#F59E0B',
  amberSoft: 'rgba(245, 158, 11, 0.13)',

  crimson: '#EF4444',
  crimsonSoft: 'rgba(239, 68, 68, 0.14)',

  sky: '#60A5FA',
  skySoft: 'rgba(96, 165, 250, 0.12)',

  slate: '#717A84',
  slateSoft: 'rgba(113, 122, 132, 0.15)',

  // Typography
  textPrimary: '#F3F5F7',
  textSecondary: '#9EA7B0',
  textMuted: '#6E7781',

  // Chart geometry
  gridLine: '#20252B',
  trackBg: '#22272E',

  // Distinct multi-segment palette for storage breakdown
  segmentPalette: [
    '#4FB3A6',
    '#60A5FA',
    '#7CC9BE',
    '#818CF8',
    '#2F8D82',
    '#93C5FD',
    '#94A3B8',
    '#64748B',
  ] as const,

  footerText: BRANDING.footer,
  brandName: BRANDING.name,
  brandAuthor: BRANDING.author,
} as const;

export const FONT_SANS =
  'Inter, Noto Sans Arabic, Noto Sans Thai, Noto Sans JP, Noto Sans TC, sans-serif';

export const FONT_MONO =
  'JetBrains Mono, Inter, Noto Sans Arabic, Noto Sans Thai, Noto Sans JP, Noto Sans TC, monospace';

export interface StateVisual {
  color: string;
  softBg: string;
  border: string;
  defaultLabel: string;
}

export function getServerStateVisual(state: ServerState): StateVisual {
  switch (state) {
    case 'running':
      return {
        color: THEME.emerald,
        softBg: THEME.emeraldSoft,
        border: 'rgba(34, 197, 94, 0.32)',
        defaultLabel: 'Running',
      };
    case 'starting':
      return {
        color: THEME.amber,
        softBg: THEME.amberSoft,
        border: 'rgba(245, 158, 11, 0.32)',
        defaultLabel: 'Starting',
      };
    case 'stopping':
      return {
        color: THEME.amber,
        softBg: THEME.amberSoft,
        border: 'rgba(245, 158, 11, 0.32)',
        defaultLabel: 'Stopping',
      };
    case 'offline':
    default:
      return {
        color: THEME.crimson,
        softBg: THEME.crimsonSoft,
        border: 'rgba(239, 68, 68, 0.32)',
        defaultLabel: 'Offline',
      };
  }
}

export function getThresholdColor(percent: number, healthyColor: string = THEME.cyan): string {
  if (!Number.isFinite(percent)) {
    return healthyColor;
  }
  if (percent >= 90) {
    return THEME.crimson;
  }
  if (percent >= 70) {
    return THEME.amber;
  }
  return healthyColor;
}
