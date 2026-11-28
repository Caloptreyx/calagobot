import { CardShell, MetaTag } from '../chrome.js';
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
      ? `PAGE ${page}/${Math.max(1, totalPages)}`
      : undefined;

  return (
    <CardShell
      width={NODE_MONITOR_WIDTH}
      height={NODE_MONITOR_HEIGHT}
      accentColor={maintenanceNodes > 0 ? THEME.amber : THEME.sky}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp ?? pageMeta}
    >
      {/* Fleet Health Header */}
      <div
        style={{
          height: 58,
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
            {title ?? labels.title ?? 'PANEL NODE FLEET'}
          </span>
          <span style={{ fontSize: 12, color: THEME.textSecondary }}>
            {subtitle ?? labels.subtitle ?? 'INFRASTRUCTURE CAPACITY & ALLOCATION TELEMETRY'}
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
          {/* Online Nodes KPI */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              borderRadius: 8,
              backgroundColor: THEME.emeraldSoft,
              border: '1px solid rgba(16, 185, 129, 0.35)',
            }}
          >
            <div style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: THEME.emerald }} />
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: THEME.emerald }}>
              {onlineNodes}/{totalNodes} {labels.nodesOnline ?? 'ONLINE'}
            </span>
          </div>

          {/* Maintenance KPI */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              borderRadius: 8,
              backgroundColor: maintenanceNodes > 0 ? THEME.amberSoft : THEME.surface,
              border: `1px solid ${maintenanceNodes > 0 ? 'rgba(245, 158, 11, 0.35)' : THEME.border}`,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 12,
                fontWeight: 700,
                color: maintenanceNodes > 0 ? THEME.amber : THEME.textSecondary,
              }}
            >
              {maintenanceNodes} {labels.maintenance ?? 'MAINT'}
            </span>
          </div>

          {/* Total Servers KPI */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              borderRadius: 8,
              backgroundColor: THEME.skySoft,
              border: '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: THEME.sky }}>
              {totalServers} {labels.servers ?? 'SERVERS'}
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
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 14, color: THEME.textMuted }}>
              {labels.empty ?? 'No nodes available.'}
            </span>
          </div>
        ) : (
          rows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              style={{
                height: 137,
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
                const statusLabel = !isOnline
                  ? (labels.offlineBadge ?? 'OFFLINE')
                  : node.maintenance
                    ? (labels.maintBadge ?? 'MAINT')
                    : (labels.onlineBadge ?? 'HEALTHY');

                return (
                  <div
                    key={`${node.name}-${colIdx}`}
                    style={{
                      width: 467,
                      height: 137,
                      backgroundColor: THEME.surface,
                      border: `1px solid ${node.maintenance ? 'rgba(245, 158, 11, 0.35)' : THEME.border}`,
                      borderRadius: 12,
                      paddingLeft: 14,
                      paddingRight: 14,
                      paddingTop: 11,
                      paddingBottom: 11,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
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
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 999,
                            backgroundColor: statusColor,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: 15,
                            fontWeight: 700,
                            color: THEME.textPrimary,
                          }}
                        >
                          {truncateText(node.name, 20)}
                        </span>
                        <MetaTag text={truncateText(node.locationName, 14)} />
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          paddingLeft: 8,
                          paddingRight: 8,
                          paddingTop: 2,
                          paddingBottom: 2,
                          borderRadius: 999,
                          backgroundColor: statusBg,
                          border: `1px solid ${statusColor}`,
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 9.5,
                            fontWeight: 700,
                            color: statusColor,
                            letterSpacing: '0.06em',
                          }}
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>

                    {/* FQDN + CPU / Server Count Row */}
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
                          fontFamily: FONT_MONO,
                          fontSize: 11,
                          color: THEME.cyan,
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
                        }}
                      >
                        {node.cpuPercent !== undefined ? (
                          <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: THEME.textSecondary }}>
                            {labels.cpu ?? 'CPU'} {formatPercent(node.cpuPercent, 0)}
                            {node.cpuThreads ? ` (${node.cpuThreads}T)` : ''}
                          </span>
                        ) : null}
                        <span style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 700, color: THEME.textPrimary }}>
                          {node.serversOnline !== undefined
                            ? `${node.serversOnline}/${node.serversTotal}`
                            : `${node.serversTotal}`}{' '}
                          {labels.servers ?? 'SRV'}
                        </span>
                      </div>
                    </div>

                    {/* Memory Allocation Bar */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ width: 42, fontSize: 10.5, fontWeight: 700, color: THEME.textMuted }}>
                        {labels.memory ?? 'RAM'}
                      </span>
                      <ProgressBar
                        percent={memPct}
                        width={220}
                        height={7}
                        healthyColor={THEME.emerald}
                      />
                      <span
                        style={{
                          width: 158,
                          fontFamily: FONT_MONO,
                          fontSize: 10.5,
                          color: THEME.textSecondary,
                          textAlign: rtl ? 'left' : 'right',
                        }}
                      >
                        {formatBytes(node.memoryUsedBytes, 1)} / {formatBytes(node.memoryTotalBytes, 0)}
                      </span>
                    </div>

                    {/* Disk Allocation Bar */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ width: 42, fontSize: 10.5, fontWeight: 700, color: THEME.textMuted }}>
                        {labels.disk ?? 'DISK'}
                      </span>
                      <ProgressBar
                        percent={diskPct}
                        width={220}
                        height={7}
                        healthyColor={THEME.sky}
                      />
                      <span
                        style={{
                          width: 158,
                          fontFamily: FONT_MONO,
                          fontSize: 10.5,
                          color: THEME.textSecondary,
                          textAlign: rtl ? 'left' : 'right',
                        }}
                      >
                        {formatBytes(node.diskUsedBytes, 1)} / {formatBytes(node.diskTotalBytes, 0)}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Keep 2-column alignment when last row has 1 card */}
              {row.length === 1 ? <div style={{ width: 467 }} /> : null}
            </div>
          ))
        )}
      </div>
    </CardShell>
  );
}
