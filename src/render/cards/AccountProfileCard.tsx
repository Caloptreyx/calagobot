import { CardShell, MetaTag, StatusPill } from '../chrome.js';
import { getInitials, maskEmailAddress, truncateText } from '../format.js';
import { FONT_MONO, THEME } from '../theme.js';

export const ACCOUNT_PROFILE_WIDTH = 880;
export const ACCOUNT_PROFILE_HEIGHT = 420;

export interface AccountProfileLabels {
  admin?: string;
  member?: string;
  twoFactor?: string;
  oauthLink?: string;
  enabled?: string;
  disabled?: string;
  linked?: string;
  notLinked?: string;
  permissions?: string;
  userPerms?: string;
  serverPerms?: string;
  adminPerms?: string;
  panelHost?: string;
  language?: string;
  footer?: string;
}

export interface AccountProfileCardProps {
  username: string;
  fullName?: string;
  email: string;
  maskEmail?: boolean;
  roleName?: string;
  isAdmin: boolean;
  twoFactorEnabled: boolean;
  twoFactorMethods?: string[];
  oauthLinked: boolean;
  oauthProviderName?: string;
  panelHost: string;
  language: string;
  permissionCounts: {
    user: number;
    server: number;
    admin: number;
  };
  timestamp?: string;
  rtl?: boolean;
  labels?: AccountProfileLabels;
}

export function AccountProfileCard(props: AccountProfileCardProps) {
  const {
    username,
    fullName,
    email,
    maskEmail = false,
    roleName,
    isAdmin,
    twoFactorEnabled,
    twoFactorMethods = [],
    oauthLinked,
    oauthProviderName,
    panelHost,
    language,
    permissionCounts,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const accent = isAdmin ? THEME.sky : THEME.cyan;
  const displayEmail = maskEmail ? maskEmailAddress(email) : email;
  const initials = getInitials(fullName || username);

  return (
    <CardShell
      width={ACCOUNT_PROFILE_WIDTH}
      height={ACCOUNT_PROFILE_HEIGHT}
      accentColor={accent}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp ?? panelHost}
    >
      {/* Identity Header Card */}
      <div
        style={{
          height: 100,
          backgroundColor: THEME.surface,
          border: `1px solid ${THEME.border}`,
          borderRadius: 12,
          paddingLeft: 18,
          paddingRight: 18,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 16,
            minWidth: 0,
          }}
        >
          {/* Geometric Avatar Initials Badge */}
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 14,
              backgroundColor: THEME.surfaceElevated,
              border: `2px solid ${accent}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 24,
                fontWeight: 700,
                color: accent,
                letterSpacing: '0.04em',
              }}
            >
              {initials}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <span
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  color: THEME.textPrimary,
                  letterSpacing: '-0.015em',
                }}
              >
                {truncateText(username, 28)}
              </span>
              {fullName ? (
                <span style={{ fontSize: 13, color: THEME.textSecondary }}>
                  {truncateText(fullName, 26)}
                </span>
              ) : null}
            </div>

            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 12.5,
                color: THEME.textMuted,
              }}
            >
              {truncateText(displayEmail, 42)}
            </span>
          </div>
        </div>

        {/* Role + Panel Admin Pills */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 7,
            flexShrink: 0,
          }}
        >
          <StatusPill
            label={isAdmin ? (labels.admin ?? 'PANEL ADMIN') : (labels.member ?? 'STANDARD USER')}
            color={isAdmin ? THEME.sky : THEME.cyan}
            softBg={isAdmin ? THEME.skySoft : THEME.cyanSoft}
            border={isAdmin ? 'rgba(56, 189, 248, 0.4)' : THEME.borderCyan}
            rtl={rtl}
          />
          {roleName ? <MetaTag text={truncateText(roleName, 24)} /> : null}
        </div>
      </div>

      {/* Security & OAuth Status Row */}
      <div
        style={{
          height: 88,
          display: 'flex',
          flexDirection: 'row',
          gap: 12,
          marginBottom: 14,
        }}
      >
        {/* 2FA Status Card */}
        <div
          style={{
            flex: 1,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: THEME.textSecondary,
                letterSpacing: '0.06em',
              }}
            >
              {labels.twoFactor ?? 'TWO-FACTOR AUTH'}
            </span>
            <StatusPill
              label={twoFactorEnabled ? (labels.enabled ?? 'ENABLED') : (labels.disabled ?? 'DISABLED')}
              color={twoFactorEnabled ? THEME.emerald : THEME.amber}
              softBg={twoFactorEnabled ? THEME.emeraldSoft : THEME.amberSoft}
              border={
                twoFactorEnabled
                  ? 'rgba(16, 185, 129, 0.35)'
                  : 'rgba(245, 158, 11, 0.35)'
              }
              rtl={rtl}
            />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {twoFactorMethods.length > 0 ? (
              twoFactorMethods.slice(0, 3).map((m, idx) => (
                <MetaTag key={idx} text={m.toUpperCase()} mono accent={THEME.emerald} />
              ))
            ) : (
              <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: THEME.textMuted }}>
                {twoFactorEnabled ? 'TOTP' : 'NO ACTIVE FACTORS'}
              </span>
            )}
          </div>
        </div>

        {/* Panel OAuth Link Status Card */}
        <div
          style={{
            flex: 1,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: THEME.textSecondary,
                letterSpacing: '0.06em',
              }}
            >
              {labels.oauthLink ?? 'PANEL OAUTH LINK'}
            </span>
            <StatusPill
              label={oauthLinked ? (labels.linked ?? 'LINKED') : (labels.notLinked ?? 'NOT LINKED')}
              color={oauthLinked ? THEME.cyan : THEME.slate}
              softBg={oauthLinked ? THEME.cyanSoft : THEME.slateSoft}
              border={oauthLinked ? THEME.borderCyan : 'rgba(100, 116, 139, 0.35)'}
              rtl={rtl}
            />
          </div>

          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11.5,
              color: oauthLinked ? THEME.textPrimary : THEME.textMuted,
            }}
          >
            {oauthProviderName ?? (oauthLinked ? 'Discord OAuth2' : 'API Key Auth')}
          </span>
        </div>
      </div>

      {/* Bottom Row: Permission Counters + Panel Host & Preferred Language */}
      <div
        style={{
          height: 128,
          display: 'flex',
          flexDirection: 'row',
          gap: 12,
        }}
      >
        {/* Granted Permission Counts */}
        <div
          style={{
            width: 468,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: THEME.textSecondary,
              letterSpacing: '0.06em',
            }}
          >
            {labels.permissions ?? 'GRANTED PERMISSIONS'}
          </span>

          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              gap: 10,
            }}
          >
            {[
              {
                label: labels.userPerms ?? 'USER',
                count: permissionCounts.user,
                color: THEME.cyan,
              },
              {
                label: labels.serverPerms ?? 'SERVER',
                count: permissionCounts.server,
                color: THEME.emerald,
              },
              {
                label: labels.adminPerms ?? 'ADMIN',
                count: permissionCounts.admin,
                color: THEME.sky,
              },
            ].map((item, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.borderSubtle}`,
                  borderRadius: 9,
                  paddingLeft: 12,
                  paddingRight: 12,
                  paddingTop: 9,
                  paddingBottom: 9,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: THEME.textMuted,
                    letterSpacing: '0.06em',
                  }}
                >
                  {item.label}
                </span>
                <span
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 22,
                    fontWeight: 700,
                    color: item.count > 0 ? item.color : THEME.textMuted,
                  }}
                >
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Linked Panel Host & Preferred Language */}
        <div
          style={{
            flex: 1,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: THEME.textMuted,
                letterSpacing: '0.06em',
              }}
            >
              {labels.panelHost ?? 'LINKED PANEL HOST'}
            </span>
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 700,
                color: THEME.cyan,
              }}
            >
              {truncateText(panelHost, 34)}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 8,
              borderTop: `1px solid ${THEME.borderSubtle}`,
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: THEME.textMuted,
                letterSpacing: '0.06em',
              }}
            >
              {labels.language ?? 'PREFERRED LOCALE'}
            </span>
            <MetaTag text={language} mono accent={THEME.textPrimary} />
          </div>
        </div>
      </div>
    </CardShell>
  );
}
