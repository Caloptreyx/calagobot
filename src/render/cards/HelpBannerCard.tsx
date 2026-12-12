import type { CSSProperties } from 'react';
import { StatusPill } from '../chrome.js';
import { truncateText } from '../format.js';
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
  headline = 'Calagobot',
  subtitle = 'Manage your Calagopus servers from Discord',
  statusLabel = 'Online',
  badgeText = '37 languages',
  rtl = false,
}: HelpBannerCardProps) {
  const dirStyle: CSSProperties = rtl ? { direction: 'rtl' } : { direction: 'ltr' };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      style={{
        width: HELP_BANNER_WIDTH,
        height: HELP_BANNER_HEIGHT,
        backgroundColor: THEME.canvas,
        border: `1px solid ${THEME.border}`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        fontFamily: FONT_SANS,
        color: THEME.textPrimary,
        ...dirStyle,
      }}
    >
      {/* Restrained single teal top accent line */}
      <div
        style={{
          width: '100%',
          height: 2,
          backgroundColor: THEME.cyan,
          opacity: 0.9,
          flexShrink: 0,
        }}
      />

      {/* Main row */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingLeft: 32,
          paddingRight: 32,
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 22, minWidth: 0, flex: 1 }}>
          {/* Clean Emblem */}
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: 18,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg
              width="48"
              height="48"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M32 7L53 19V45L32 57L11 45V19L32 7Z"
                stroke={THEME.cyan}
                strokeWidth="2.6"
                fill={THEME.cyanSoft}
              />
              <path
                d="M22 25L32 19L42 25V39L32 45L22 39V25Z"
                stroke={THEME.textSecondary}
                strokeWidth="2"
              />
              <circle cx="32" cy="32" r="4.5" fill={THEME.cyan} />
            </svg>
          </div>

          {/* Brand & Concise Copy */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
            <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
              <span
                style={{
                  fontSize: 30,
                  fontWeight: 700,
                  letterSpacing: rtl ? '0' : '-0.02em',
                  lineHeight: 1.15,
                  color: THEME.textPrimary,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(headline, 36)}
              </span>
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.cyan,
                  whiteSpace: 'nowrap',
                }}
              >
                v{version}
              </span>
            </div>

            <span
              style={{
                fontSize: 15,
                color: THEME.textSecondary,
                whiteSpace: 'nowrap',
              }}
            >
              {truncateText(subtitle, 60)}
            </span>

            {author ? (
              <span
                style={{
                  fontSize: 12,
                  color: THEME.textMuted,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(author, 32)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Right status cluster */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <StatusPill
            label={truncateText(statusLabel, 20)}
            color={THEME.emerald}
            softBg={THEME.emeraldSoft}
            border="rgba(34, 197, 94, 0.32)"
            rtl={rtl}
          />

          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11.5,
              color: THEME.textMuted,
              whiteSpace: 'nowrap',
            }}
          >
            {truncateText(badgeText, 28)}
          </span>
        </div>
      </div>
    </div>
  );
}
