import type { ServerState } from '../../calagopus/types.js';
import { CardShell, MetaTag, StatusPill } from '../chrome.js';
import {
  clampPercent,
  formatBytes,
  formatPercent,
  formatUptimeMs,
  truncateText,
} from '../format.js';
import { AreaSparkline, RadialGauge } from '../svg-charts.js';
import {
  FONT_MONO,
  FONT_SANS,
  THEME,
  getServerStateVisual,
  getThresholdColor,
} from '../theme.js';

export const SERVER_DASHBOARD_WIDTH = 960;
export const SERVER_DASHBOARD_HEIGHT = 540;

export interface ServerDashboardLabels {
  cpu?: string;
  ram?: string;
  disk?: string;
  uptime?: string;
  network?: string;
  diskIo?: string;
  rx?: string;
  tx?: string;
  read?: string;
  write?: string;
  cpuTrend?: string;
  ramTrend?: string;
  unlimited?: string;
  suspended?: string;
  maintenance?: string;
  peak?: string;
  current?: string;
  footer?: string;
}

export interface ServerDashboardCardProps {
  serverName: string;
  serverId?: string;
  state: ServerState;
  stateLabel?: string;
  eggName?: string;
  nodeName?: string;
  locationName?: string;
  address?: string;
  uptimeMs: number;
  /** Raw CPU usage percentage (e.g. 42.5 where limit may be 100 or 200). */
  cpuAbsolute: number;
  /** CPU limit percentage (0 or omitted = 100% normalized scale). */
  cpuLimit?: number;
  memoryBytes: number;
  memoryLimitBytes: number;
  diskBytes: number;
  diskLimitBytes: number;
  networkRxBytes: number;
  networkTxBytes: number;
  diskReadBytes?: number;
  diskWriteBytes?: number;
  cpuHistory?: number[];
  memoryHistory?: number[];
  suspended?: boolean;
  nodeMaintenance?: boolean;
  timestamp?: string;
  rtl?: boolean;
  labels?: ServerDashboardLabels;
}

export function ServerDashboardCard(props: ServerDashboardCardProps) {
  const {
    serverName,
    serverId,
    state,
    stateLabel,
    eggName,
    nodeName,
    locationName,
    address,
    uptimeMs,
    cpuAbsolute,
    cpuLimit = 100,
    memoryBytes,
    memoryLimitBytes,
    diskBytes,
    diskLimitBytes,
    networkRxBytes,
    networkTxBytes,
    diskReadBytes = 0,
    diskWriteBytes = 0,
    cpuHistory = [],
    memoryHistory = [],
    suspended = false,
    nodeMaintenance = false,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const stateVis = getServerStateVisual(state);
  const effectiveCpuLimit = cpuLimit > 0 ? cpuLimit : 100;
  const cpuPct = clampPercent((cpuAbsolute / effectiveCpuLimit) * 100);
  const ramPct =
    memoryLimitBytes > 0 ? clampPercent((memoryBytes / memoryLimitBytes) * 100) : 0;
  const diskPct =
    diskLimitBytes > 0 ? clampPercent((diskBytes / diskLimitBytes) * 100) : 0;

  const unlimitedLabel = labels.unlimited ?? '∞';
  const cpuSeries = cpuHistory.length > 0 ? cpuHistory : [cpuPct, cpuPct];
  const ramSeries = memoryHistory.length > 0 ? memoryHistory : [ramPct, ramPct];

  const cpuPeak = Math.max(...cpuSeries, 0);
  const ramPeak = Math.max(...ramSeries, 0);

  const metaParts = [
    eggName ? truncateText(eggName, 26) : null,
    nodeName ? truncateText(nodeName, 22) : null,
    locationName ? truncateText(locationName, 22) : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <CardShell
      width={SERVER_DASHBOARD_WIDTH}
      height={SERVER_DASHBOARD_HEIGHT}
      accentColor={stateVis.color}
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
        {/* Header Row: State + Server Identity on start, Uptime + Endpoint on end */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              minWidth: 0,
              flex: 1,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                minWidth: 0,
              }}
            >
              <StatusPill
                label={stateLabel ?? stateVis.defaultLabel}
                color={stateVis.color}
                softBg={stateVis.softBg}
                border={stateVis.border}
                rtl={rtl}
              />
              <span
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  color: THEME.textPrimary,
                  letterSpacing: rtl ? '0' : '-0.015em',
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}
              >
                {truncateText(serverName, 32)}
              </span>
              {serverId ? (
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    color: THEME.textMuted,
                    flexShrink: 0,
                  }}
                >
                  {serverId}
                </span>
              ) : null}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                overflow: 'hidden',
              }}
            >
              {metaParts.length > 0 ? (
                <span
                  style={{
                    fontSize: 12.5,
                    color: THEME.textSecondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                  }}
                >
                  {metaParts.join(' · ')}
                </span>
              ) : null}
              {suspended ? (
                <MetaTag text={labels.suspended ?? 'Suspended'} accent={THEME.crimson} />
              ) : null}
              {nodeMaintenance ? (
                <MetaTag text={labels.maintenance ?? 'Maintenance'} accent={THEME.amber} />
              ) : null}
            </div>
          </div>

          {/* Uptime & Address */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 5,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'baseline',
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 500,
                  color: THEME.textSecondary,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.uptime ?? 'Uptime', 18)}
              </span>
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  fontWeight: 700,
                  color: THEME.textPrimary,
                  whiteSpace: 'nowrap',
                }}
              >
                {state === 'offline' ? '—' : formatUptimeMs(uptimeMs)}
              </span>
            </div>

            {address ? (
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 11.5,
                  color: THEME.cyan,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(address, 32)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Middle Band: 3 Resource Gauges + I/O Summary */}
        <div
          style={{
            height: 214,
            display: 'flex',
            flexDirection: 'row',
            gap: 14,
          }}
        >
          {/* CPU / RAM / Disk Gauges — restrained teal when healthy, amber/red on threshold */}
          <div
            style={{
              width: 558,
              display: 'flex',
              flexDirection: 'row',
              gap: 12,
            }}
          >
            {/* CPU */}
            <div
              style={{
                flex: 1,
                backgroundColor: THEME.surface,
                border: `1px solid ${THEME.border}`,
                borderRadius: 10,
                paddingTop: 14,
                paddingBottom: 14,
                paddingLeft: 10,
                paddingRight: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <RadialGauge
                percent={cpuPct}
                label={labels.cpu ?? 'CPU'}
                valueText={formatPercent(cpuAbsolute, 1)}
                size={132}
                strokeWidth={9}
                color={getThresholdColor(cpuPct, THEME.cyan)}
                arcDegrees={270}
              />
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.textPrimary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatPercent(cpuAbsolute, 1)} / {cpuLimit > 0 ? `${cpuLimit}%` : unlimitedLabel}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 10.5,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatPercent(cpuPct, 0)}
                </span>
              </div>
            </div>

            {/* Memory */}
            <div
              style={{
                flex: 1,
                backgroundColor: THEME.surface,
                border: `1px solid ${THEME.border}`,
                borderRadius: 10,
                paddingTop: 14,
                paddingBottom: 14,
                paddingLeft: 10,
                paddingRight: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <RadialGauge
                percent={ramPct}
                label={labels.ram ?? 'Memory'}
                valueText={memoryLimitBytes > 0 ? formatPercent(ramPct, 0) : formatBytes(memoryBytes, 1)}
                size={132}
                strokeWidth={9}
                color={getThresholdColor(ramPct, THEME.cyan)}
                arcDegrees={270}
              />
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.textPrimary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatBytes(memoryBytes, 1)}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 10.5,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  / {memoryLimitBytes > 0 ? formatBytes(memoryLimitBytes, 1) : unlimitedLabel}
                </span>
              </div>
            </div>

            {/* Disk */}
            <div
              style={{
                flex: 1,
                backgroundColor: THEME.surface,
                border: `1px solid ${THEME.border}`,
                borderRadius: 10,
                paddingTop: 14,
                paddingBottom: 14,
                paddingLeft: 10,
                paddingRight: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <RadialGauge
                percent={diskPct}
                label={labels.disk ?? 'Disk'}
                valueText={diskLimitBytes > 0 ? formatPercent(diskPct, 0) : formatBytes(diskBytes, 1)}
                size={132}
                strokeWidth={9}
                color={getThresholdColor(diskPct, THEME.cyan)}
                arcDegrees={270}
              />
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 600,
                    color: THEME.textPrimary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatBytes(diskBytes, 1)}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 10.5,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  / {diskLimitBytes > 0 ? formatBytes(diskLimitBytes, 1) : unlimitedLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Clean un-nested Network & Disk I/O panels */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minWidth: 0,
            }}
          >
            {/* Network I/O */}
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
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: THEME.textSecondary,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}
              >
                {truncateText(labels.network ?? 'Network I/O', 28)}
              </span>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    minWidth: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: THEME.cyan,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    ↓ {truncateText(labels.rx ?? 'Inbound', 14)}
                  </span>
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      textAlign: rtl ? 'right' : 'left',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatBytes(networkRxBytes, 1)}
                  </span>
                </div>

                <div
                  style={{
                    width: 1,
                    height: 36,
                    backgroundColor: THEME.borderSubtle,
                    flexShrink: 0,
                  }}
                />

                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    minWidth: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: THEME.sky,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    ↑ {truncateText(labels.tx ?? 'Outbound', 14)}
                  </span>
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      textAlign: rtl ? 'right' : 'left',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatBytes(networkTxBytes, 1)}
                  </span>
                </div>
              </div>
            </div>

            {/* Disk I/O */}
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
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: THEME.textSecondary,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}
              >
                {truncateText(labels.diskIo ?? 'Disk I/O', 28)}
              </span>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    minWidth: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: THEME.textMuted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    {truncateText(labels.read ?? 'Read', 14)}
                  </span>
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      textAlign: rtl ? 'right' : 'left',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatBytes(diskReadBytes, 1)}
                  </span>
                </div>

                <div
                  style={{
                    width: 1,
                    height: 36,
                    backgroundColor: THEME.borderSubtle,
                    flexShrink: 0,
                  }}
                />

                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    minWidth: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: THEME.textMuted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    {truncateText(labels.write ?? 'Write', 14)}
                  </span>
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      fontWeight: 700,
                      color: THEME.textPrimary,
                      textAlign: rtl ? 'right' : 'left',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatBytes(diskWriteBytes, 1)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Sparklines: CPU & Memory Trends */}
        <div
          style={{
            height: 140,
            display: 'flex',
            flexDirection: 'row',
            gap: 14,
          }}
        >
          {/* CPU Sparkline */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 12,
              paddingBottom: 10,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  minWidth: 0,
                  flex: 1,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: 10,
                    height: 3,
                    borderRadius: 999,
                    backgroundColor: THEME.cyan,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontFamily: FONT_SANS,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: THEME.textSecondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                  }}
                >
                  {truncateText(labels.cpuTrend ?? 'CPU trend', 32)}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  gap: 5,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(labels.peak ?? 'Peak', 12)}
                </span>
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
                  {formatPercent(cpuPeak, 1)}
                </span>
              </div>
            </div>

            <AreaSparkline
              values={cpuSeries}
              width={412}
              height={88}
              color={THEME.cyan}
              minValue={0}
              maxValue={Math.max(100, cpuPeak)}
              gradientId="dash-cpu-spark"
            />
          </div>

          {/* Memory Sparkline */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 10,
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 12,
              paddingBottom: 10,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  minWidth: 0,
                  flex: 1,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: 10,
                    height: 3,
                    borderRadius: 999,
                    backgroundColor: THEME.sky,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontFamily: FONT_SANS,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: THEME.textSecondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                  }}
                >
                  {truncateText(labels.ramTrend ?? 'Memory trend', 32)}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'baseline',
                  gap: 5,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(labels.peak ?? 'Peak', 12)}
                </span>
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
                  {formatPercent(ramPeak, 1)}
                </span>
              </div>
            </div>

            <AreaSparkline
              values={ramSeries}
              width={412}
              height={88}
              color={THEME.sky}
              minValue={0}
              maxValue={100}
              gradientId="dash-ram-spark"
            />
          </div>
        </div>
      </div>
    </CardShell>
  );
}
