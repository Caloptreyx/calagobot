import type { ServerState } from '../../calagopus/types.js';
import { CardShell, MetaTag } from '../chrome.js';
import { clampPercent, formatPercent, truncateText } from '../format.js';
import { ProgressBar } from '../svg-charts.js';
import { FONT_MONO, THEME, getServerStateVisual } from '../theme.js';

export const SERVER_LIST_WIDTH = 960;
export const SERVER_LIST_HEIGHT = 560;

export interface ServerListCardItem {
  uuidShort: string;
  name: string;
  state: ServerState;
  stateLabel?: string;
  nodeName: string;
  eggName?: string;
  cpuPercent: number;
  cpuDisplay?: string;
  memoryPercent: number;
  memoryDisplay?: string;
  address?: string;
  suspended?: boolean;
}

export interface ServerListLabels {
  title?: string;
  subtitle?: string;
  online?: string;
  total?: string;
  page?: string;
  colServer?: string;
  colNode?: string;
  colCpu?: string;
  colRam?: string;
  colEndpoint?: string;
  empty?: string;
  footer?: string;
}

export interface ServerListCardProps {
  title?: string;
  subtitle?: string;
  servers: ServerListCardItem[];
  page: number;
  totalPages: number;
  totalServers: number;
  onlineCount?: number;
  timestamp?: string;
  rtl?: boolean;
  labels?: ServerListLabels;
}

export function ServerListCard(props: ServerListCardProps) {
  const {
    title,
    subtitle,
    servers,
    page,
    totalPages,
    totalServers,
    onlineCount,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const visibleServers = servers.slice(0, 6);
  const computedOnline =
    onlineCount ?? servers.filter((s) => s.state === 'running').length;

  return (
    <CardShell
      width={SERVER_LIST_WIDTH}
      height={SERVER_LIST_HEIGHT}
      accentColor={THEME.cyan}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp ?? `${labels.page ?? 'PAGE'} ${page}/${Math.max(1, totalPages)}`}
    >
      {/* Header */}
      <div
        style={{
          height: 56,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: THEME.textPrimary,
              letterSpacing: '-0.015em',
            }}
          >
            {title ?? labels.title ?? 'SERVER FLEET'}
          </span>
          <span style={{ fontSize: 12, color: THEME.textSecondary }}>
            {subtitle ?? labels.subtitle ?? 'LIVE CONTAINER TELEMETRY OVERVIEW'}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              paddingLeft: 11,
              paddingRight: 11,
              paddingTop: 5,
              paddingBottom: 5,
              borderRadius: 8,
              backgroundColor: THEME.emeraldSoft,
              border: '1px solid rgba(16, 185, 129, 0.35)',
            }}
          >
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                backgroundColor: THEME.emerald,
              }}
            />
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: THEME.emerald }}>
              {computedOnline} {labels.online ?? 'ONLINE'}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 11,
              paddingRight: 11,
              paddingTop: 5,
              paddingBottom: 5,
              borderRadius: 8,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
            }}
          >
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: THEME.textPrimary }}>
              {totalServers} {labels.total ?? 'TOTAL'}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 11,
              paddingRight: 11,
              paddingTop: 5,
              paddingBottom: 5,
              borderRadius: 8,
              backgroundColor: THEME.cyanSoft,
              border: `1px solid ${THEME.borderCyan}`,
            }}
          >
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: THEME.cyan }}>
              {labels.page ?? 'PAGE'} {page}/{Math.max(1, totalPages)}
            </span>
          </div>
        </div>
      </div>

      {/* Column Headers */}
      <div
        style={{
          height: 30,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 14,
          paddingRight: 14,
          gap: 8,
          backgroundColor: THEME.surfaceInset,
          border: `1px solid ${THEME.borderSubtle}`,
          borderRadius: 8,
          marginBottom: 8,
        }}
      >
        <span style={{ width: 256, fontSize: 10, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
          {labels.colServer ?? 'SERVER'}
        </span>
        <span style={{ width: 132, fontSize: 10, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
          {labels.colNode ?? 'NODE'}
        </span>
        <span style={{ width: 158, fontSize: 10, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
          {labels.colCpu ?? 'CPU'}
        </span>
        <span style={{ width: 158, fontSize: 10, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
          {labels.colRam ?? 'MEMORY'}
        </span>
        <span
          style={{
            flex: 1,
            fontSize: 10,
            fontWeight: 700,
            color: THEME.textMuted,
            letterSpacing: '0.07em',
            textAlign: rtl ? 'left' : 'right',
          }}
        >
          {labels.colEndpoint ?? 'ENDPOINT'}
        </span>
      </div>

      {/* Fleet Rows (up to 6) */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        {visibleServers.length === 0 ? (
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 14, color: THEME.textMuted }}>
              {labels.empty ?? 'No servers found on this page.'}
            </span>
          </div>
        ) : (
          visibleServers.map((srv, idx) => {
            const vis = getServerStateVisual(srv.state);
            const cpuVal = clampPercent(srv.cpuPercent);
            const memVal = clampPercent(srv.memoryPercent);

            return (
              <div
                key={`${srv.uuidShort}-${idx}`}
                style={{
                  height: 57,
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingLeft: 14,
                  paddingRight: 14,
                  gap: 8,
                  backgroundColor: idx % 2 === 0 ? THEME.surface : '#0E1524',
                  border: `1px solid ${THEME.border}`,
                  borderRadius: 10,
                }}
              >
                {/* State LED + Server Name & Meta */}
                <div
                  style={{
                    width: 256,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 11,
                  }}
                >
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      backgroundColor: srv.suspended ? THEME.crimson : vis.color,
                      flexShrink: 0,
                    }}
                  />
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: THEME.textPrimary,
                      }}
                    >
                      {truncateText(srv.name, 22)}
                    </span>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: THEME.textMuted }}>
                        {srv.uuidShort}
                      </span>
                      {srv.eggName ? (
                        <span style={{ fontSize: 10, color: THEME.textSecondary }}>
                          • {truncateText(srv.eggName, 16)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Node Tag */}
                <div style={{ width: 132, display: 'flex', flexDirection: 'row' }}>
                  <MetaTag text={truncateText(srv.nodeName, 14)} />
                </div>

                {/* CPU Mini Progress */}
                <div
                  style={{
                    width: 158,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <ProgressBar
                    percent={cpuVal}
                    width={96}
                    height={7}
                    healthyColor={THEME.cyan}
                  />
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      width: 48,
                    }}
                  >
                    {srv.cpuDisplay ?? formatPercent(cpuVal, 0)}
                  </span>
                </div>

                {/* RAM Mini Progress */}
                <div
                  style={{
                    width: 158,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <ProgressBar
                    percent={memVal}
                    width={96}
                    height={7}
                    healthyColor={THEME.emerald}
                  />
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      width: 48,
                    }}
                  >
                    {srv.memoryDisplay ?? formatPercent(memVal, 0)}
                  </span>
                </div>

                {/* Primary Endpoint */}
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    justifyContent: 'flex-end',
                  }}
                >
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      color: srv.address ? THEME.cyan : THEME.textMuted,
                    }}
                  >
                    {srv.address ? truncateText(srv.address, 21) : '—'}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </CardShell>
  );
}
