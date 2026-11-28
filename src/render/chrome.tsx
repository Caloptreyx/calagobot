import type { ReactNode } from 'react';
import { FONT_MONO, FONT_SANS, THEME } from './theme.js';

export interface CardShellProps {
  width: number;
  height: number;
  accentColor?: string;
  rtl?: boolean;
  footerText?: string;
  footerMeta?: string;
  children: ReactNode;
}

/**
 * Precision dark instrumentation card frame with geometric top accent stripe
 * and the `Calagobot • Made by Caloptreyx` telemetry footer watermark.
 */
export function CardShell({
  width,
  height,
  accentColor = THEME.cyan,
  rtl = false,
  footerText = THEME.footerText,
  footerMeta,
  children,
}: CardShellProps) {
  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      style={{
        width,
        height,
        direction: rtl ? 'rtl' : 'ltr',
        backgroundColor: THEME.canvas,
        color: THEME.textPrimary,
        fontFamily: FONT_SANS,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        border: `1px solid ${THEME.border}`,
        boxSizing: 'border-box',
      }}
    >
      {/* Top geometric telemetry accent stripe */}
      <div
        style={{
          width: '100%',
          height: 4,
          display: 'flex',
          flexDirection: 'row',
          backgroundColor: THEME.surfaceElevated,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: 190,
            height: 4,
            backgroundColor: accentColor,
          }}
        />
        <div
          style={{
            width: 36,
            height: 4,
            backgroundColor: THEME.sky,
            opacity: 0.75,
          }}
        />
        <div
          style={{
            width: 14,
            height: 4,
            backgroundColor: THEME.emerald,
            opacity: 0.65,
          }}
        />
      </div>

      {/* Subtle corner grid accent SVG in top-right (or top-left in RTL) */}
      <div
        style={{
          position: 'absolute',
          top: 4,
          right: rtl ? undefined : 0,
          left: rtl ? 0 : undefined,
          width: 240,
          height: 96,
          display: 'flex',
          opacity: 0.35,
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={240}
          height={96}
          viewBox="0 0 240 96"
        >
          <path
            d="M0 24 H240 M0 48 H240 M0 72 H240 M40 0 V96 M80 0 V96 M120 0 V96 M160 0 V96 M200 0 V96"
            stroke="#1E293B"
            strokeWidth={1}
            fill="none"
          />
          <circle cx={rtl ? 40 : 200} cy={24} r={2.5} fill={accentColor} />
          <circle cx={rtl ? 80 : 160} cy={48} r={2} fill="#38BDF8" />
        </svg>
      </div>

      {/* Main content region */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          paddingLeft: 26,
          paddingRight: 26,
          paddingTop: 20,
          paddingBottom: 14,
          position: 'relative',
          minHeight: 0,
        }}
      >
        {children}
      </div>

      {/* Instrumentation watermark footer */}
      <div
        style={{
          height: 36,
          paddingLeft: 26,
          paddingRight: 26,
          borderTop: `1px solid ${THEME.borderSubtle}`,
          backgroundColor: '#090D14',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div
            style={{
              width: 7,
              height: 7,
              borderRadius: 2,
              backgroundColor: accentColor,
            }}
          />
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: THEME.textSecondary,
              letterSpacing: '0.02em',
            }}
          >
            {footerText}
          </span>
        </div>

        <span
          dir="ltr"
          style={{
            direction: 'ltr',
            fontFamily: FONT_MONO,
            fontSize: 11,
            color: THEME.textMuted,
          }}
        >
          {footerMeta ?? 'CALAGOPUS TELEMETRY'}
        </span>
      </div>
    </div>
  );
}

export interface StatusPillProps {
  label: string;
  color: string;
  softBg: string;
  border: string;
  rtl?: boolean;
}

export function StatusPill({
  label,
  color,
  softBg,
  border,
}: StatusPillProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingLeft: 11,
        paddingRight: 11,
        paddingTop: 4,
        paddingBottom: 4,
        borderRadius: 999,
        backgroundColor: softBg,
        border: `1px solid ${border}`,
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: 7,
          height: 7,
          borderRadius: 999,
          backgroundColor: color,
        }}
      />
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          color,
          letterSpacing: '0.06em',
        }}
      >
        {label}
      </span>
    </div>
  );
}

export interface MetaTagProps {
  text: string;
  mono?: boolean;
  accent?: string;
}

export function MetaTag({ text, mono = false, accent }: MetaTagProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        paddingLeft: 9,
        paddingRight: 9,
        paddingTop: 3,
        paddingBottom: 3,
        borderRadius: 6,
        backgroundColor: THEME.surfaceElevated,
        border: `1px solid ${THEME.border}`,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          fontFamily: mono ? FONT_MONO : FONT_SANS,
          fontSize: 11,
          fontWeight: 600,
          color: accent ?? THEME.textSecondary,
        }}
      >
        {text}
      </span>
    </div>
  );
}
