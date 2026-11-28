import type { CSSProperties } from 'react';
import { FONT_MONO, FONT_SANS, THEME } from '../theme.js';

export const HELP_BANNER_WIDTH = 880;
export const HELP_BANNER_HEIGHT = 220;

export interface HelpBannerCardProps {
  version: string;
  author: string;
  headline?: string;
  subtitle?: string;
  statusLabel?: string;
  badgeText?: string;
  rtl?: boolean;
}

export function HelpBannerCard({
  version,
  author,
  headline = 'Welcome to Calagobot!',
  subtitle = 'Your Calagopus server wingman',
  statusLabel = 'ONLINE',
  badgeText = '37 LANGUAGES • READY',
  rtl = false,
}: HelpBannerCardProps) {
  const dirStyle: CSSProperties = rtl ? { direction: 'rtl' } : { direction: 'ltr' };

  return (
    <div
      style={{
        width: HELP_BANNER_WIDTH,
        height: HELP_BANNER_HEIGHT,
        backgroundColor: THEME.canvas,
        backgroundImage: `radial-gradient(440px 220px at 16% 50%, rgba(34, 211, 238, 0.14), transparent 72%), radial-gradient(360px 200px at 88% 20%, rgba(16, 185, 129, 0.10), transparent 70%)`,
        borderRadius: 16,
        border: `1px solid ${THEME.border}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        fontFamily: FONT_SANS,
        color: THEME.textPrimary,
        ...dirStyle,
      }}
    >
      {/* Top accent bar */}
      <div
        style={{
          width: '100%',
          height: 4,
          backgroundImage: `linear-gradient(90deg, ${THEME.cyan}, ${THEME.emerald}, ${THEME.sky})`,
        }}
      />

      {/* Main row */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '24px 34px',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {/* Emblem */}
          <div
            style={{
              width: 108,
              height: 108,
              borderRadius: 24,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 32px rgba(34, 211, 238, 0.12)',
            }}
          >
            <svg
              width="66"
              height="66"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M32 6L54 18.5V45.5L32 58L10 45.5V18.5L32 6Z"
                stroke="#22D3EE"
                strokeWidth="2.8"
                fill="rgba(34, 211, 238, 0.08)"
              />
              <path
                d="M22 25L32 19L42 25V39L32 45L22 39V25Z"
                stroke="#10B981"
                strokeWidth="2.4"
              />
              <circle cx="32" cy="32" r="5" fill="#22D3EE" />
            </svg>
          </div>

          {/* Brand & Meta */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(34, 211, 238, 0.14)',
                  border: '1px solid rgba(34, 211, 238, 0.35)',
                  color: THEME.cyan,
                  fontSize: 13,
                  fontWeight: 700,
                  fontFamily: FONT_MONO,
                }}
              >
                v{version}
              </div>
              <div
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.border}`,
                  color: THEME.textSecondary,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Made by {author}
              </div>
            </div>

            <div
              style={{
                fontSize: 34,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                lineHeight: 1.1,
                color: THEME.textPrimary,
              }}
            >
              {headline}
            </div>

            <div
              style={{
                fontSize: 16,
                color: THEME.textSecondary,
              }}
            >
              {subtitle}
            </div>
          </div>
        </div>

        {/* Right status cluster */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: rtl ? 'flex-start' : 'flex-end',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 999,
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: THEME.emerald,
              fontSize: 13,
              fontWeight: 700,
              fontFamily: FONT_MONO,
            }}
          >
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: THEME.emerald,
              }}
            />
            <span>{statusLabel}</span>
          </div>

          <div
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              color: THEME.textMuted,
              fontSize: 12,
              fontFamily: FONT_MONO,
            }}
          >
            {badgeText}
          </div>
        </div>
      </div>
    </div>
  );
}
