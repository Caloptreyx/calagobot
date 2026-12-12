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

  const displayEmail = maskEmail ? maskEmailAddress(email) : email;
  const initials = getInitials(fullName || username);

  const permColumns = [
    {
      label: truncateText(labels.userPerms ?? 'User', 14),
      count: permissionCounts.user,
    },
    {
      label: truncateText(labels.serverPerms ?? 'Server', 14),
      count: permissionCounts.server,
    },
    {
      label: truncateText(labels.adminPerms ?? 'Admin', 14),
      count: permissionCounts.admin,
    },
  ];

  return (
    <CardShell
      width={ACCOUNT_PROFILE_WIDTH}
      height={ACCOUNT_PROFILE_HEIGHT}
      accentColor={THEME.cyan}
      rtl={rtl}
      footerText={labels.footer}
      footerMeta={timestamp}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        {/* Identity Header */}
        <div
          style={{
            height: 94,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 10,
            paddingLeft: 18,
            paddingRight: 18,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 16,
              minWidth: 0,
              flex: 1,
            }}
          >
            {/* Avatar Initials Badge */}
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 12,
                backgroundColor: THEME.surfaceElevated,
                border: `1.5px solid ${THEME.borderCyan}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 21,
                  fontWeight: 700,
                  color: THEME.cyan,
                }}
              >
                {initials}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 22,
                    fontWeight: 700,
                    color: THEME.textPrimary,
                    letterSpacing: rtl ? '0' : '-0.015em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(username, 26)}
                </span>
                {fullName ? (
                  <span style={{ fontSize: 13, color: THEME.textSecondary, whiteSpace: 'nowrap' }}>
                    {truncateText(fullName, 24)}
                  </span>
                ) : null}
              </div>

              {displayEmail ? (
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(displayEmail, 42)}
                </span>
              ) : null}
            </div>
          </div>

          {/* Role + Admin Status */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <StatusPill
              label={isAdmin ? (labels.admin ?? 'Panel Admin') : (labels.member ?? 'Standard User')}
              color={THEME.cyan}
              softBg={THEME.cyanSoft}
              border={THEME.borderCyan}
              rtl={rtl}
            />
            {roleName ? (
              <span style={{ fontSize: 11.5, color: THEME.textSecondary, whiteSpace: 'nowrap' }}>
                {truncateText(roleName, 26)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Security & OAuth Status Row */}
        <div
          style={{
            height: 86,
            display: 'flex',
            flexDirection: 'row',
            gap: 12,
          }}
        >
          {/* 2FA Status */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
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
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: THEME.textSecondary,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.twoFactor ?? 'Two-factor auth', 26)}
              </span>
              <StatusPill
                label={twoFactorEnabled ? (labels.enabled ?? 'Enabled') : (labels.disabled ?? 'Disabled')}
                color={twoFactorEnabled ? THEME.emerald : THEME.amber}
                softBg={twoFactorEnabled ? THEME.emeraldSoft : THEME.amberSoft}
                border={
                  twoFactorEnabled
                    ? 'rgba(34, 197, 94, 0.32)'
                    : 'rgba(245, 158, 11, 0.32)'
                }
                rtl={rtl}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {twoFactorMethods.length > 0 ? (
                twoFactorMethods.slice(0, 3).map((m, idx) => (
                  <MetaTag key={idx} text={m.toUpperCase()} mono />
                ))
              ) : (
                <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: THEME.textMuted }}>
                  {twoFactorEnabled ? 'TOTP' : 'No active factors'}
                </span>
              )}
            </div>
          </div>

          {/* Panel OAuth Link Status */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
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
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: THEME.textSecondary,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.oauthLink ?? 'Panel OAuth link', 26)}
              </span>
              <StatusPill
                label={oauthLinked ? (labels.linked ?? 'Linked') : (labels.notLinked ?? 'Not linked')}
                color={oauthLinked ? THEME.cyan : THEME.slate}
                softBg={oauthLinked ? THEME.cyanSoft : THEME.slateSoft}
                border={oauthLinked ? THEME.borderCyan : 'rgba(113, 122, 132, 0.32)'}
                rtl={rtl}
              />
            </div>

            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11.5,
                color: oauthLinked ? THEME.textPrimary : THEME.textMuted,
                whiteSpace: 'nowrap',
              }}
            >
              {truncateText(
                oauthProviderName ?? (oauthLinked ? 'Discord OAuth2' : 'API key auth'),
                38,
              )}
            </span>
          </div>
        </div>

        {/* Bottom Row: Permission Counters + Panel Host & Locale */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'row',
            gap: 12,
          }}
        >
          {/* Granted Permission Counts — clean hairline columns without box-in-box */}
          <div
            style={{
              width: 468,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 12,
              paddingBottom: 14,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: THEME.textSecondary,
                whiteSpace: 'nowrap',
              }}
            >
              {truncateText(labels.permissions ?? 'Granted permissions', 36)}
            </span>

            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                paddingTop: 6,
              }}
            >
              {permColumns.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  {idx > 0 ? (
                    <div
                      style={{
                        width: 1,
                        height: 46,
                        backgroundColor: THEME.borderSubtle,
                        marginLeft: 4,
                        marginRight: 16,
                      }}
                    />
                  ) : null}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 500,
                        color: THEME.textMuted,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.label}
                    </span>
                    <span
                      dir="ltr"
                      style={{
                        direction: 'ltr',
                        fontFamily: FONT_MONO,
                        fontSize: 25,
                        fontWeight: 700,
                        color: item.count > 0 ? THEME.textPrimary : THEME.textMuted,
                        lineHeight: 1.05,
                      }}
                    >
                      {item.count}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Linked Panel Host & Preferred Locale */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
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
                  fontSize: 10.5,
                  fontWeight: 500,
                  color: THEME.textMuted,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.panelHost ?? 'Panel host', 28)}
              </span>
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  fontWeight: 600,
                  color: THEME.cyan,
                  whiteSpace: 'nowrap',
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
                  fontSize: 10.5,
                  fontWeight: 500,
                  color: THEME.textMuted,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.language ?? 'Locale', 22)}
              </span>
              <MetaTag text={language} mono accent={THEME.textPrimary} />
            </div>
          </div>
        </div>
      </div>
    </CardShell>
  );
}
