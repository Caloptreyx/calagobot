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
 * Neutral dark card shell with restrained top accent line and optional metadata strip.
 * Omits repeated brand watermarks unless `footerText` is explicitly passed.
 */
export function CardShell({
  width,
  height,
  accentColor = THEME.cyan,
  rtl = false,
  footerText,
  footerMeta,
  children,
}: CardShellProps) {
  const hasFooter = Boolean(footerText || footerMeta);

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
      {/* Restrained top accent line */}
      <div
        style={{
          width: '100%',
          height: 2,
          backgroundColor: accentColor,
          opacity: 0.9,
          flexShrink: 0,
        }}
      />

      {/* Main content region */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          paddingLeft: 26,
          paddingRight: 26,
          paddingTop: 20,
          paddingBottom: hasFooter ? 12 : 20,
          position: 'relative',
          minHeight: 0,
        }}
      >
        {children}
      </div>

      {/* Optional metadata footer — rendered only when explicit text or meta is supplied */}
      {hasFooter ? (
        <div
          style={{
            height: 28,
            paddingLeft: 26,
            paddingRight: 26,
            borderTop: `1px solid ${THEME.borderSubtle}`,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: footerText ? 'space-between' : 'flex-end',
            flexShrink: 0,
          }}
        >
          {footerText ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: THEME.textMuted,
              }}
            >
              {footerText}
            </span>
          ) : null}

          {footerMeta ? (
            <span
              dir="ltr"
              style={{
                direction: 'ltr',
                fontFamily: FONT_MONO,
                fontSize: 10.5,
                color: THEME.textMuted,
              }}
            >
              {footerMeta}
            </span>
          ) : null}
        </div>
      ) : null}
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
  rtl = false,
}: StatusPillProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingLeft: 10,
        paddingRight: 10,
        paddingTop: 3,
        paddingBottom: 3,
        borderRadius: 999,
        backgroundColor: softBg,
        border: `1px solid ${border}`,
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: 6,
          height: 6,
          borderRadius: 999,
          backgroundColor: color,
          flexShrink: 0,
        }}
      />
      <span
        style={{
          fontSize: 11,
          fontWeight: 600,
          color,
          letterSpacing: rtl ? '0' : '0.01em',
          whiteSpace: 'nowrap',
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
        paddingLeft: 8,
        paddingRight: 8,
        paddingTop: 2,
        paddingBottom: 2,
        borderRadius: 5,
        backgroundColor: THEME.surfaceElevated,
        border: `1px solid ${THEME.borderSubtle}`,
        flexShrink: 0,
      }}
    >
      <span
        style={{
          fontFamily: mono ? FONT_MONO : FONT_SANS,
          fontSize: 11,
          fontWeight: 500,
          color: accent ?? THEME.textSecondary,
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </span>
    </div>
  );
}
