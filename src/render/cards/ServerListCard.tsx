import type { ServerState } from '../../calagopus/types.js';
import { CardShell } from '../chrome.js';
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
      footerText={labels.footer}
      footerMeta={timestamp}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: THEME.textPrimary,
              letterSpacing: rtl ? '0' : '-0.015em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {truncateText(title ?? labels.title ?? 'Servers', 36)}
          </span>
          <span
            style={{
              fontSize: 12,
              color: THEME.textSecondary,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {truncateText(subtitle ?? labels.subtitle ?? 'Live status and resource load', 56)}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingLeft: 10,
              paddingRight: 10,
              paddingTop: 4,
              paddingBottom: 4,
              borderRadius: 999,
              backgroundColor: THEME.emeraldSoft,
              border: '1px solid rgba(34, 197, 94, 0.32)',
            }}
          >
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: THEME.emerald,
              }}
            />
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11.5,
                fontWeight: 600,
                color: THEME.emerald,
                whiteSpace: 'nowrap',
              }}
            >
              {computedOnline}/{totalServers} {truncateText(labels.online ?? 'online', 12)}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 10,
              paddingRight: 10,
              paddingTop: 4,
              paddingBottom: 4,
              borderRadius: 6,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11.5,
                fontWeight: 600,
                color: THEME.textSecondary,
                whiteSpace: 'nowrap',
              }}
            >
              {truncateText(labels.page ?? 'Page', 10)} {page}/{Math.max(1, totalPages)}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Table Surface (minimal hairline dividers instead of 7 separate boxes) */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: THEME.surface,
          border: `1px solid ${THEME.border}`,
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {/* Column Headers */}
        <div
          style={{
            height: 32,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: 16,
            paddingRight: 16,
            gap: 10,
            backgroundColor: THEME.surfaceInset,
            borderBottom: `1px solid ${THEME.border}`,
            flexShrink: 0,
          }}
        >
          <span style={{ width: 266, fontSize: 10.5, fontWeight: 600, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
            {truncateText(labels.colServer ?? 'Server', 20)}
          </span>
          <span style={{ width: 124, fontSize: 10.5, fontWeight: 600, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
            {truncateText(labels.colNode ?? 'Node', 14)}
          </span>
          <span style={{ width: 156, fontSize: 10.5, fontWeight: 600, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
            {truncateText(labels.colCpu ?? 'CPU', 14)}
          </span>
          <span style={{ width: 156, fontSize: 10.5, fontWeight: 600, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
            {truncateText(labels.colRam ?? 'Memory', 14)}
          </span>
          <span
            style={{
              flex: 1,
              fontSize: 10.5,
              fontWeight: 600,
              color: THEME.textMuted,
              textAlign: rtl ? 'left' : 'right',
              whiteSpace: 'nowrap',
            }}
          >
            {truncateText(labels.colEndpoint ?? 'Address', 16)}
          </span>
        </div>

        {/* Fleet Rows (up to 6) */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {visibleServers.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontSize: 13.5, color: THEME.textMuted }}>
                {labels.empty ?? 'No servers found on this page.'}
              </span>
            </div>
          ) : (
            visibleServers.map((srv, idx) => {
              const vis = getServerStateVisual(srv.state);
              const cpuVal = clampPercent(srv.cpuPercent);
              const memVal = clampPercent(srv.memoryPercent);
              const statusColor = srv.suspended ? THEME.crimson : vis.color;
              const explicitStateText = srv.suspended
                ? 'Suspended'
                : (srv.stateLabel ?? vis.defaultLabel);

              return (
                <div
                  key={`${srv.uuidShort}-${idx}`}
                  style={{
                    flex: 1,
                    maxHeight: 68,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingLeft: 16,
                    paddingRight: 16,
                    gap: 10,
                    borderBottom:
                      idx < visibleServers.length - 1
                        ? `1px solid ${THEME.borderSubtle}`
                        : undefined,
                  }}
                >
                  {/* State indicator + explicit state text + Server Name */}
                  <div
                    style={{
                      width: 266,
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 11,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        backgroundColor: statusColor,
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
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: THEME.textPrimary,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {truncateText(srv.name, 23)}
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            color: statusColor,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {truncateText(explicitStateText, 12)}
                        </span>
                        <span
                          dir="ltr"
                          style={{
                            direction: 'ltr',
                            fontFamily: FONT_MONO,
                            fontSize: 10,
                            color: THEME.textMuted,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {srv.uuidShort}
                        </span>
                        {srv.eggName ? (
                          <span style={{ fontSize: 10, color: THEME.textSecondary, whiteSpace: 'nowrap' }}>
                            · {truncateText(srv.eggName, 14)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Node */}
                  <div style={{ width: 124, display: 'flex', alignItems: 'center' }}>
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        color: THEME.textSecondary,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {truncateText(srv.nodeName, 14)}
                    </span>
                  </div>

                  {/* CPU Bar (restrained teal healthy, amber/red threshold) */}
                  <div
                    style={{
                      width: 156,
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <ProgressBar
                      percent={cpuVal}
                      width={92}
                      height={6}
                      healthyColor={THEME.cyan}
                    />
                    <span
                      dir="ltr"
                      style={{
                        direction: 'ltr',
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        fontWeight: 600,
                        color: THEME.textPrimary,
                        width: 50,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {srv.cpuDisplay ?? formatPercent(cpuVal, 0)}
                    </span>
                  </div>

                  {/* Memory Bar (restrained teal healthy, amber/red threshold) */}
                  <div
                    style={{
                      width: 156,
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <ProgressBar
                      percent={memVal}
                      width={92}
                      height={6}
                      healthyColor={THEME.cyan}
                    />
                    <span
                      dir="ltr"
                      style={{
                        direction: 'ltr',
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        fontWeight: 600,
                        color: THEME.textPrimary,
                        width: 50,
                        whiteSpace: 'nowrap',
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
                        color: srv.address ? THEME.textSecondary : THEME.textMuted,
                        whiteSpace: 'nowrap',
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
      </div>
    </CardShell>
  );
}
