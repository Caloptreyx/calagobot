import { BRANDING } from '../config/branding.js';
import type { ServerState } from '../calagopus/types.js';

export const THEME = {
  // Deep obsidian telemetry surfaces (Grafana × Linear/Vercel dark precision)
  canvas: '#0B0F17',
  surface: '#111827',
  surfaceElevated: '#161F31',
  surfaceInset: '#0D1320',
  surfaceTerminal: '#070B12',

  // Hairline instrumentation borders
  border: '#23304A',
  borderSubtle: '#1B253B',
  borderHighlight: '#2E4062',
  borderCyan: '#164E63',

  // Brand & semantic accents
  cyan: '#22D3EE',
  cyanSoft: 'rgba(34, 211, 238, 0.14)',
  cyanMuted: '#0891B2',

  emerald: '#10B981',
  emeraldSoft: 'rgba(16, 185, 129, 0.14)',

  amber: '#F59E0B',
  amberSoft: 'rgba(245, 158, 11, 0.15)',

  crimson: '#EF4444',
  crimsonSoft: 'rgba(239, 68, 68, 0.16)',

  sky: '#38BDF8',
  skySoft: 'rgba(56, 189, 248, 0.14)',

  slate: '#64748B',
  slateSoft: 'rgba(100, 116, 139, 0.18)',

  // Typography
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  // Chart geometry
  gridLine: '#1D2940',
  trackBg: '#1C263B',

  // Multi-segment palette (zero generic purple gradients)
  segmentPalette: [
    '#22D3EE',
    '#10B981',
    '#38BDF8',
    '#F59E0B',
    '#FB7185',
    '#14B8A6',
    '#60A5FA',
    '#94A3B8',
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
        border: 'rgba(16, 185, 129, 0.35)',
        defaultLabel: 'RUNNING',
      };
    case 'starting':
      return {
        color: THEME.amber,
        softBg: THEME.amberSoft,
        border: 'rgba(245, 158, 11, 0.35)',
        defaultLabel: 'STARTING',
      };
    case 'stopping':
      return {
        color: THEME.amber,
        softBg: THEME.amberSoft,
        border: 'rgba(245, 158, 11, 0.35)',
        defaultLabel: 'STOPPING',
      };
    case 'offline':
    default:
      return {
        color: THEME.crimson,
        softBg: THEME.crimsonSoft,
        border: 'rgba(239, 68, 68, 0.35)',
        defaultLabel: 'OFFLINE',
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
