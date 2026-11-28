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

  return (
    <CardShell
      width={SERVER_DASHBOARD_WIDTH}
      height={SERVER_DASHBOARD_HEIGHT}
      accentColor={stateVis.color}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp}
    >
      {/* Header Row */}
      <div
        style={{
          height: 72,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 14,
        }}
      >
        {/* Left: Status, Server Name, Metadata Chips */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            flex: 1,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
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
                fontSize: 23,
                fontWeight: 700,
                color: THEME.textPrimary,
                letterSpacing: '-0.015em',
                lineHeight: 1.15,
              }}
            >
              {truncateText(serverName, 34)}
            </span>
            {serverId ? (
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 12,
                  color: THEME.textMuted,
                  backgroundColor: THEME.surface,
                  border: `1px solid ${THEME.borderSubtle}`,
                  paddingLeft: 8,
                  paddingRight: 8,
                  paddingTop: 2,
                  paddingBottom: 2,
                  borderRadius: 5,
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
            }}
          >
            {eggName ? <MetaTag text={truncateText(eggName, 26)} accent={THEME.cyan} /> : null}
            {nodeName ? <MetaTag text={truncateText(nodeName, 22)} /> : null}
            {locationName ? <MetaTag text={truncateText(locationName, 20)} /> : null}
            {suspended ? (
              <MetaTag text={labels.suspended ?? 'SUSPENDED'} accent={THEME.crimson} />
            ) : null}
            {nodeMaintenance ? (
              <MetaTag text={labels.maintenance ?? 'MAINTENANCE'} accent={THEME.amber} />
            ) : null}
          </div>
        </div>

        {/* Right: Uptime & Endpoint */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 8,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: THEME.textMuted,
                letterSpacing: '0.05em',
              }}
            >
              {labels.uptime ?? 'UPTIME'}
            </span>
            <span
              dir="ltr"
              style={{
                direction: 'ltr',
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 700,
                color: THEME.textPrimary,
              }}
            >
              {state === 'offline' ? '—' : formatUptimeMs(uptimeMs)}
            </span>
          </div>

          {address ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                backgroundColor: THEME.surfaceInset,
                border: `1px solid ${THEME.borderSubtle}`,
                borderRadius: 6,
                paddingLeft: 10,
                paddingRight: 10,
                paddingTop: 3,
                paddingBottom: 3,
              }}
            >
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  color: THEME.cyan,
                }}
              >
                {truncateText(address, 30)}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Middle Band: 3 Radial Gauges + Live I/O Panels */}
      <div
        style={{
          height: 224,
          display: 'flex',
          flexDirection: 'row',
          gap: 16,
          marginBottom: 14,
        }}
      >
        {/* 3 Gauge Instrumentation Tiles */}
        <div
          style={{
            width: 566,
            display: 'flex',
            flexDirection: 'row',
            gap: 12,
          }}
        >
          {/* CPU Tile */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 12,
              padding: 14,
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
              size={136}
              strokeWidth={10}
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
                  fontWeight: 700,
                  color: THEME.textPrimary,
                }}
              >
                {formatPercent(cpuAbsolute, 1)} / {cpuLimit > 0 ? `${cpuLimit}%` : unlimitedLabel}
              </span>
              <span style={{ fontSize: 10, color: THEME.textMuted }}>
                {formatPercent(cpuPct, 0)} {labels.cpu ?? 'CPU'}
              </span>
            </div>
          </div>

          {/* RAM Tile */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <RadialGauge
              percent={ramPct}
              label={labels.ram ?? 'RAM'}
              valueText={memoryLimitBytes > 0 ? formatPercent(ramPct, 0) : formatBytes(memoryBytes, 1)}
              size={136}
              strokeWidth={10}
              color={getThresholdColor(ramPct, THEME.emerald)}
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
                  fontWeight: 700,
                  color: THEME.textPrimary,
                }}
              >
                {formatBytes(memoryBytes, 1)}
              </span>
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 10,
                  color: THEME.textMuted,
                }}
              >
                / {memoryLimitBytes > 0 ? formatBytes(memoryLimitBytes, 1) : unlimitedLabel}
              </span>
            </div>
          </div>

          {/* DISK Tile */}
          <div
            style={{
              flex: 1,
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <RadialGauge
              percent={diskPct}
              label={labels.disk ?? 'DISK'}
              valueText={diskLimitBytes > 0 ? formatPercent(diskPct, 0) : formatBytes(diskBytes, 1)}
              size={136}
              strokeWidth={10}
              color={getThresholdColor(diskPct, THEME.sky)}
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
                  fontWeight: 700,
                  color: THEME.textPrimary,
                }}
              >
                {formatBytes(diskBytes, 1)}
              </span>
              <span
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 10,
                  color: THEME.textMuted,
                }}
              >
                / {diskLimitBytes > 0 ? formatBytes(diskLimitBytes, 1) : unlimitedLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Right Telemetry Stack: Network I/O + Disk I/O */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {/* Network I/O Panel */}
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
                  letterSpacing: '0.07em',
                }}
              >
                {labels.network ?? 'NETWORK I/O'}
              </span>
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: THEME.cyan,
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                gap: 12,
              }}
            >
              <div
                style={{
                  flex: 1,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.borderSubtle}`,
                  borderRadius: 8,
                  paddingLeft: 11,
                  paddingRight: 11,
                  paddingTop: 8,
                  paddingBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: THEME.cyan }}>
                  ↓ {labels.rx ?? 'RX IN'}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.textPrimary,
                    textAlign: rtl ? 'right' : 'left',
                  }}
                >
                  {formatBytes(networkRxBytes, 1)}
                </span>
              </div>

              <div
                style={{
                  flex: 1,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.borderSubtle}`,
                  borderRadius: 8,
                  paddingLeft: 11,
                  paddingRight: 11,
                  paddingTop: 8,
                  paddingBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: THEME.emerald }}>
                  ↑ {labels.tx ?? 'TX OUT'}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.textPrimary,
                    textAlign: rtl ? 'right' : 'left',
                  }}
                >
                  {formatBytes(networkTxBytes, 1)}
                </span>
              </div>
            </div>
          </div>

          {/* Disk I/O Panel */}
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
                  letterSpacing: '0.07em',
                }}
              >
                {labels.diskIo ?? 'DISK I/O'}
              </span>
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: THEME.sky,
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                gap: 12,
              }}
            >
              <div
                style={{
                  flex: 1,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.borderSubtle}`,
                  borderRadius: 8,
                  paddingLeft: 11,
                  paddingRight: 11,
                  paddingTop: 8,
                  paddingBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: THEME.sky }}>
                  {labels.read ?? 'READ'}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.textPrimary,
                    textAlign: rtl ? 'right' : 'left',
                  }}
                >
                  {formatBytes(diskReadBytes, 1)}
                </span>
              </div>

              <div
                style={{
                  flex: 1,
                  backgroundColor: THEME.surfaceElevated,
                  border: `1px solid ${THEME.borderSubtle}`,
                  borderRadius: 8,
                  paddingLeft: 11,
                  paddingRight: 11,
                  paddingTop: 8,
                  paddingBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: THEME.amber }}>
                  {labels.write ?? 'WRITE'}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 15,
                    fontWeight: 700,
                    color: THEME.textPrimary,
                    textAlign: rtl ? 'right' : 'left',
                  }}
                >
                  {formatBytes(diskWriteBytes, 1)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Sparklines: Historical CPU & RAM */}
      <div
        style={{
          height: 140,
          display: 'flex',
          flexDirection: 'row',
          gap: 16,
        }}
      >
        {/* CPU Sparkline */}
        <div
          style={{
            flex: 1,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 10,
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
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: THEME.cyan,
                }}
              />
              <span
                style={{
                  fontFamily: FONT_SANS,
                  fontSize: 11,
                  fontWeight: 700,
                  color: THEME.textSecondary,
                  letterSpacing: '0.06em',
                }}
              >
                {labels.cpuTrend ?? 'CPU UTILIZATION TREND'}
              </span>
            </div>
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                color: THEME.textMuted,
              }}
            >
              {labels.peak ?? 'PEAK'} {formatPercent(cpuPeak, 1)}
            </span>
          </div>

          <AreaSparkline
            values={cpuSeries}
            width={413}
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
            borderRadius: 12,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 10,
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
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  backgroundColor: THEME.emerald,
                }}
              />
              <span
                style={{
                  fontFamily: FONT_SANS,
                  fontSize: 11,
                  fontWeight: 700,
                  color: THEME.textSecondary,
                  letterSpacing: '0.06em',
                }}
              >
                {labels.ramTrend ?? 'MEMORY UTILIZATION TREND'}
              </span>
            </div>
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                color: THEME.textMuted,
              }}
            >
              {labels.peak ?? 'PEAK'} {formatPercent(ramPeak, 1)}
            </span>
          </div>

          <AreaSparkline
            values={ramSeries}
            width={413}
            height={88}
            color={THEME.emerald}
            minValue={0}
            maxValue={100}
            gradientId="dash-ram-spark"
          />
        </div>
      </div>
    </CardShell>
  );
}
