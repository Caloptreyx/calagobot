import { CardShell, StatusPill } from '../chrome.js';
import { clampPercent, formatBytes, formatPercent, truncateText } from '../format.js';
import { ProgressBar } from '../svg-charts.js';
import { FONT_MONO, THEME } from '../theme.js';

export const NODE_MONITOR_WIDTH = 1000;
export const NODE_MONITOR_HEIGHT = 580;

export interface NodeMonitorCardItem {
  name: string;
  fqdn: string;
  locationName: string;
  maintenance: boolean;
  online?: boolean;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  cpuPercent?: number;
  cpuThreads?: number;
  serversOnline?: number;
  serversTotal: number;
}

export interface NodeMonitorLabels {
  title?: string;
  subtitle?: string;
  nodesOnline?: string;
  maintenance?: string;
  servers?: string;
  memory?: string;
  disk?: string;
  cpu?: string;
  onlineBadge?: string;
  maintBadge?: string;
  offlineBadge?: string;
  empty?: string;
  footer?: string;
}

export interface NodeMonitorCardProps {
  title?: string;
  subtitle?: string;
  totalNodes: number;
  onlineNodes: number;
  maintenanceNodes: number;
  totalServers: number;
  nodes: NodeMonitorCardItem[];
  page?: number;
  totalPages?: number;
  timestamp?: string;
  rtl?: boolean;
  labels?: NodeMonitorLabels;
}

export function NodeMonitorCard(props: NodeMonitorCardProps) {
  const {
    title,
    subtitle,
    totalNodes,
    onlineNodes,
    maintenanceNodes,
    totalServers,
    nodes,
    page,
    totalPages,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const visibleNodes = nodes.slice(0, 6);
  const rows: NodeMonitorCardItem[][] = [];
  for (let i = 0; i < visibleNodes.length; i += 2) {
    rows.push(visibleNodes.slice(i, i + 2));
  }

  const pageMeta =
    page !== undefined && totalPages !== undefined
      ? `Page ${page}/${Math.max(1, totalPages)}`
      : undefined;

  const topAccent =
    totalNodes > 0 && onlineNodes < totalNodes
      ? THEME.crimson
      : maintenanceNodes > 0
        ? THEME.amber
        : THEME.cyan;

  return (
    <CardShell
      width={NODE_MONITOR_WIDTH}
      height={NODE_MONITOR_HEIGHT}
      accentColor={topAccent}
      rtl={rtl}
      footerText={labels.footer}
      footerMeta={timestamp ?? pageMeta}
    >
      {/* Fleet Health Header */}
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
            {truncateText(title ?? labels.title ?? 'Node status', 36)}
          </span>
          <span
            style={{
              fontSize: 12,
              color: THEME.textSecondary,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {truncateText(subtitle ?? labels.subtitle ?? 'Capacity and server allocation', 58)}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            flexShrink: 0,
          }}
        >
          {/* Online Nodes KPI */}
          <StatusPill
            label={`${onlineNodes}/${totalNodes} ${truncateText(labels.nodesOnline ?? 'online', 12)}`}
            color={onlineNodes === totalNodes && totalNodes > 0 ? THEME.emerald : THEME.amber}
            softBg={onlineNodes === totalNodes && totalNodes > 0 ? THEME.emeraldSoft : THEME.amberSoft}
            border={
              onlineNodes === totalNodes && totalNodes > 0
                ? 'rgba(34, 197, 94, 0.32)'
                : 'rgba(245, 158, 11, 0.32)'
            }
            rtl={rtl}
          />

          {/* Maintenance KPI */}
          {maintenanceNodes > 0 ? (
            <StatusPill
              label={`${maintenanceNodes} ${truncateText(labels.maintenance ?? 'maint', 12)}`}
              color={THEME.amber}
              softBg={THEME.amberSoft}
              border="rgba(245, 158, 11, 0.32)"
              rtl={rtl}
            />
          ) : null}

          {/* Total Servers */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 11,
              paddingRight: 11,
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
              {totalServers} {truncateText(labels.servers ?? 'servers', 12)}
            </span>
          </div>
        </div>
      </div>

      {/* Node Cards Grid (up to 6 cards in 3x2) */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {rows.length === 0 ? (
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 13.5, color: THEME.textMuted }}>
              {labels.empty ?? 'No nodes available.'}
            </span>
          </div>
        ) : (
          rows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              style={{
                flex: 1,
                maxHeight: 152,
                display: 'flex',
                flexDirection: 'row',
                gap: 12,
              }}
            >
              {row.map((node, colIdx) => {
                const isOnline = node.online !== false;
                const memPct =
                  node.memoryTotalBytes > 0
                    ? clampPercent((node.memoryUsedBytes / node.memoryTotalBytes) * 100)
                    : 0;
                const diskPct =
                  node.diskTotalBytes > 0
                    ? clampPercent((node.diskUsedBytes / node.diskTotalBytes) * 100)
                    : 0;

                const statusColor = !isOnline
                  ? THEME.crimson
                  : node.maintenance
                    ? THEME.amber
                    : THEME.emerald;
                const statusBg = !isOnline
                  ? THEME.crimsonSoft
                  : node.maintenance
                    ? THEME.amberSoft
                    : THEME.emeraldSoft;
                const statusBorder = !isOnline
                  ? 'rgba(239, 68, 68, 0.32)'
                  : node.maintenance
                    ? 'rgba(245, 158, 11, 0.32)'
                    : 'rgba(34, 197, 94, 0.32)';
                const statusLabel = !isOnline
                  ? (labels.offlineBadge ?? 'Offline')
                  : node.maintenance
                    ? (labels.maintBadge ?? 'Maint')
                    : (labels.onlineBadge ?? 'Healthy');

                return (
                  <div
                    key={`${node.name}-${colIdx}`}
                    style={{
                      flex: 1,
                      backgroundColor: THEME.surface,
                      border: `1px solid ${
                        !isOnline
                          ? 'rgba(239, 68, 68, 0.28)'
                          : node.maintenance
                            ? 'rgba(245, 158, 11, 0.28)'
                            : THEME.border
                      }`,
                      borderRadius: 10,
                      paddingLeft: 15,
                      paddingRight: 15,
                      paddingTop: 11,
                      paddingBottom: 11,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      minWidth: 0,
                    }}
                  >
                    {/* Node Header */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'baseline',
                          gap: 8,
                          minWidth: 0,
                          overflow: 'hidden',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 15,
                            fontWeight: 700,
                            color: THEME.textPrimary,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {truncateText(node.name, 20)}
                        </span>
                        {node.locationName ? (
                          <span
                            style={{
                              fontSize: 11.5,
                              color: THEME.textSecondary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            · {truncateText(node.locationName, 16)}
                          </span>
                        ) : null}
                      </div>

                      <StatusPill
                        label={truncateText(statusLabel, 12)}
                        color={statusColor}
                        softBg={statusBg}
                        border={statusBorder}
                        rtl={rtl}
                      />
                    </div>

                    {/* FQDN + CPU / Server Count Row */}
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
                        dir="ltr"
                        style={{
                          direction: 'ltr',
                          fontFamily: FONT_MONO,
                          fontSize: 11,
                          color: THEME.textMuted,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {truncateText(node.fqdn, 30)}
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          flexShrink: 0,
                        }}
                      >
                        {node.cpuPercent !== undefined ? (
                          <span
                            dir="ltr"
                            style={{
                              direction: 'ltr',
                              fontFamily: FONT_MONO,
                              fontSize: 11,
                              color: THEME.textSecondary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {truncateText(labels.cpu ?? 'CPU', 8)} {formatPercent(node.cpuPercent, 0)}
                            {node.cpuThreads ? ` (${node.cpuThreads}T)` : ''}
                          </span>
                        ) : null}
                        {node.serversTotal > 0 || node.serversOnline !== undefined ? (
                          <span
                            dir="ltr"
                            style={{
                              direction: 'ltr',
                              fontFamily: FONT_MONO,
                              fontSize: 11,
                              fontWeight: 600,
                              color: THEME.textPrimary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {node.serversOnline !== undefined
                              ? `${node.serversOnline}/${node.serversTotal}`
                              : `${node.serversTotal}`}{' '}
                            {truncateText(labels.servers ?? 'srv', 8)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Memory Bar — restrained teal when healthy, amber/red on threshold */}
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
                          width: 44,
                          fontSize: 10.5,
                          fontWeight: 600,
                          color: THEME.textSecondary,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {truncateText(labels.memory ?? 'RAM', 7)}
                      </span>
                      <ProgressBar
                        percent={memPct}
                        width={216}
                        height={6}
                        healthyColor={THEME.cyan}
                      />
                      <span
                        dir="ltr"
                        style={{
                          direction: 'ltr',
                          width: 158,
                          fontFamily: FONT_MONO,
                          fontSize: 10.5,
                          color: THEME.textSecondary,
                          textAlign: 'right',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatBytes(node.memoryUsedBytes, 1)} / {formatBytes(node.memoryTotalBytes, 0)}
                      </span>
                    </div>

                    {/* Disk Bar — restrained teal when healthy, amber/red on threshold */}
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
                          width: 44,
                          fontSize: 10.5,
                          fontWeight: 600,
                          color: THEME.textSecondary,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {truncateText(labels.disk ?? 'Disk', 7)}
                      </span>
                      <ProgressBar
                        percent={diskPct}
                        width={216}
                        height={6}
                        healthyColor={THEME.cyan}
                      />
                      <span
                        dir="ltr"
                        style={{
                          direction: 'ltr',
                          width: 158,
                          fontFamily: FONT_MONO,
                          fontSize: 10.5,
                          color: THEME.textSecondary,
                          textAlign: 'right',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatBytes(node.diskUsedBytes, 1)} / {formatBytes(node.diskTotalBytes, 0)}
                      </span>
                    </div>
                  </div>
                );
              })}

              {row.length === 1 ? <div style={{ flex: 1 }} /> : null}
            </div>
          ))
        )}
      </div>
    </CardShell>
  );
}
