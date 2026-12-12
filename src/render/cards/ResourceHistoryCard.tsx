import type { ResourceHistoryPoint } from '../../calagopus/types.js';
import { CardShell } from '../chrome.js';
import { formatBytes, formatPercent, truncateText } from '../format.js';
import { AreaSparkline, DualSeriesChart } from '../svg-charts.js';
import { FONT_MONO, THEME } from '../theme.js';

export const RESOURCE_HISTORY_WIDTH = 1000;
export const RESOURCE_HISTORY_HEIGHT = 620;

export interface ResourceHistoryLabels {
  title?: string;
  cpuTitle?: string;
  cpuAvg?: string;
  cpuMax?: string;
  memoryTitle?: string;
  memoryAvg?: string;
  memoryPeak?: string;
  networkTitle?: string;
  networkRx?: string;
  networkTx?: string;
  uptimeStrip?: string;
  running?: string;
  starting?: string;
  stopping?: string;
  offline?: string;
  onlineAvailability?: string;
  samples?: string;
  footer?: string;
}

export interface ResourceHistoryCardProps {
  serverName: string;
  serverId?: string;
  timeframe: '1h' | '6h' | '24h' | '7d' | string;
  timeframeLabel?: string;
  points: ResourceHistoryPoint[];
  cpuLimit?: number;
  memoryLimitBytes?: number;
  timestamp?: string;
  rtl?: boolean;
  labels?: ResourceHistoryLabels;
}

function formatShortTime(iso: string, timeframe: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.slice(0, 5);
  }
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  if (timeframe === '7d') {
    const mon = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${mon}/${day}`;
  }
  return `${hh}:${mm}`;
}

function pickXLabels(points: ResourceHistoryPoint[], timeframe: string, count = 5): string[] {
  if (points.length === 0) return [];
  if (points.length <= count) {
    return points.map((p) => formatShortTime(p.start, timeframe));
  }
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.round(((points.length - 1) * i) / (count - 1));
    const pt = points[idx];
    if (pt) {
      out.push(formatShortTime(pt.start, timeframe));
    }
  }
  return out;
}

type SegmentKind = 'running' | 'transition' | 'offline' | 'empty';

function dominantStateSegment(point: ResourceHistoryPoint): {
  kind: SegmentKind;
  color: string;
  runningRatio: number;
} {
  const st = point.states;
  if (!st) {
    const active = (point.cpu_average ?? 0) > 0 || (point.memory_average_bytes ?? 0) > 0;
    return {
      kind: active ? 'running' : 'empty',
      color: active ? THEME.emerald : THEME.slate,
      runningRatio: active ? 1 : 0,
    };
  }
  const total = st.running + st.starting + st.stopping + st.offline;
  if (total <= 0) {
    return { kind: 'empty', color: THEME.slate, runningRatio: 0 };
  }
  if (st.running >= st.offline && st.running >= st.starting + st.stopping) {
    return { kind: 'running', color: THEME.emerald, runningRatio: st.running / total };
  }
  if (st.starting + st.stopping >= st.offline) {
    return { kind: 'transition', color: THEME.amber, runningRatio: st.running / total };
  }
  return { kind: 'offline', color: THEME.crimson, runningRatio: st.running / total };
}

export function ResourceHistoryCard(props: ResourceHistoryCardProps) {
  const {
    serverName,
    serverId,
    timeframe,
    timeframeLabel,
    points,
    cpuLimit,
    memoryLimitBytes = 0,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const cpuAvgValues = points.map((p) => Math.max(0, p.cpu_average ?? 0));
  const cpuMaxValues = points.map((p) =>
    Math.max(p.cpu_average ?? 0, p.cpu_max ?? p.cpu_average ?? 0),
  );
  const memAvgValues = points.map((p) => Math.max(0, p.memory_average_bytes ?? 0));
  const memMaxValues = points.map((p) =>
    Math.max(p.memory_average_bytes ?? 0, p.memory_max_bytes ?? p.memory_average_bytes ?? 0),
  );
  const netRxValues = points.map((p) => Math.max(0, p.network_rx_bytes ?? 0));
  const netTxValues = points.map((p) => Math.max(0, p.network_tx_bytes ?? 0));

  const latestCpuAvg = cpuAvgValues[cpuAvgValues.length - 1] ?? 0;
  const peakCpuMax = cpuMaxValues.length > 0 ? Math.max(...cpuMaxValues) : 0;
  const cpuScaleMax = Math.max(cpuLimit && cpuLimit > 0 ? cpuLimit : 100, peakCpuMax * 1.1, 10);

  const avgMemBytes =
    memAvgValues.length > 0
      ? memAvgValues.reduce((a, b) => a + b, 0) / memAvgValues.length
      : 0;
  const peakMemBytes = memMaxValues.length > 0 ? Math.max(...memMaxValues) : 0;
  const memScaleMax = Math.max(memoryLimitBytes, peakMemBytes * 1.15, 1024);

  const latestRx = netRxValues[netRxValues.length - 1] ?? 0;
  const latestTx = netTxValues[netTxValues.length - 1] ?? 0;

  const xLabels = pickXLabels(points, timeframe, 6);
  const compactXLabels = pickXLabels(points, timeframe, 4);

  const stateSegments = points.map(dominantStateSegment);
  const availabilityPct =
    stateSegments.length > 0
      ? (stateSegments.reduce((sum, s) => sum + s.runningRatio, 0) / stateSegments.length) * 100
      : 0;

  const stripWidth = 912;
  const stripHeight = 14;
  const segCount = Math.max(1, stateSegments.length);
  const segGap = segCount > 40 ? 1 : 2;
  const segWidth = Math.max(2, (stripWidth - segGap * (segCount - 1)) / segCount);

  return (
    <CardShell
      width={RESOURCE_HISTORY_WIDTH}
      height={RESOURCE_HISTORY_HEIGHT}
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
          gap: 11,
        }}
      >
        {/* Header */}
        <div
          style={{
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
              flexDirection: 'column',
              gap: 3,
              minWidth: 0,
              flex: 1,
            }}
          >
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
                  fontSize: 21,
                  fontWeight: 700,
                  color: THEME.textPrimary,
                  letterSpacing: rtl ? '0' : '-0.015em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}
              >
                {truncateText(serverName, 36)}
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
            <span
              style={{
                fontSize: 12,
                color: THEME.textSecondary,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
              }}
            >
              {truncateText(labels.title ?? 'Resource usage history', 58)}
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
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11.5,
                color: THEME.textMuted,
                whiteSpace: 'nowrap',
              }}
            >
              {points.length} {labels.samples ?? 'samples'}
            </span>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                paddingLeft: 12,
                paddingRight: 12,
                paddingTop: 4,
                paddingBottom: 4,
                borderRadius: 999,
                backgroundColor: THEME.cyanSoft,
                border: `1px solid ${THEME.borderCyan}`,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: THEME.cyan,
                  letterSpacing: rtl ? '0' : '0.02em',
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(timeframeLabel ?? timeframe.toUpperCase(), 18)}
              </span>
            </div>
          </div>
        </div>

        {/* Top Chart: CPU Avg vs Peak DualSeriesChart */}
        <div
          style={{
            height: 198,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 10,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 10,
            display: 'flex',
          }}
        >
          <DualSeriesChart
            title={labels.cpuTitle ?? 'CPU load'}
            seriesA={{
              label: labels.cpuAvg ?? 'Avg',
              values: cpuAvgValues,
              color: THEME.cyan,
              area: true,
              currentText: formatPercent(latestCpuAvg, 1),
            }}
            seriesB={{
              label: labels.cpuMax ?? 'Peak',
              values: cpuMaxValues,
              color: THEME.sky,
              dashed: true,
              area: false,
              currentText: formatPercent(peakCpuMax, 1),
            }}
            width={912}
            height={174}
            minValue={0}
            maxValue={cpuScaleMax}
            yTickFormatter={(v) => `${Math.round(v)}%`}
            xLabels={xLabels}
            rtl={rtl}
            idPrefix="hist-cpu"
          />
        </div>

        {/* Middle 2-Column Row: Memory + Network RX/TX */}
        <div
          style={{
            height: 190,
            display: 'flex',
            flexDirection: 'row',
            gap: 12,
          }}
        >
          {/* Memory Panel */}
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
                height: 24,
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: THEME.textPrimary,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  minWidth: 0,
                  flexShrink: 1,
                }}
              >
                {truncateText(labels.memoryTitle ?? 'Memory usage', 34)}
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
                <span
                  style={{
                    fontSize: 11,
                    color: THEME.textSecondary,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(labels.memoryAvg ?? 'Avg', 10)}{' '}
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontWeight: 600,
                      color: THEME.textPrimary,
                    }}
                  >
                    {formatBytes(avgMemBytes, 1)}
                  </span>
                </span>
                <span
                  style={{
                    fontSize: 11,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {truncateText(labels.memoryPeak ?? 'Max', 10)}{' '}
                  <span
                    dir="ltr"
                    style={{
                      direction: 'ltr',
                      fontFamily: FONT_MONO,
                      fontWeight: 600,
                      color: THEME.textSecondary,
                    }}
                  >
                    {formatBytes(peakMemBytes, 1)}
                  </span>
                </span>
              </div>
            </div>

            <AreaSparkline
              values={memAvgValues}
              width={433}
              height={114}
              color={THEME.cyan}
              minValue={0}
              maxValue={memScaleMax}
              gradientId="hist-mem-spark"
            />

            <div
              dir="ltr"
              style={{
                direction: 'ltr',
                height: 18,
                display: 'flex',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              {compactXLabels.map((lbl, idx) => (
                <span
                  key={idx}
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 10,
                    color: THEME.textMuted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {lbl}
                </span>
              ))}
            </div>
          </div>

          {/* Network RX/TX Panel */}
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
              overflow: 'hidden',
            }}
          >
            <DualSeriesChart
              title={labels.networkTitle ?? 'Network traffic'}
              seriesA={{
                label: labels.networkRx ?? 'RX',
                values: netRxValues,
                color: THEME.cyan,
                area: true,
                currentText: formatBytes(latestRx, 1),
              }}
              seriesB={{
                label: labels.networkTx ?? 'TX',
                values: netTxValues,
                color: THEME.sky,
                dashed: true,
                area: false,
                currentText: formatBytes(latestTx, 1),
              }}
              width={433}
              height={166}
              minValue={0}
              yTickFormatter={(v) => formatBytes(v, 0)}
              xLabels={compactXLabels}
              rtl={rtl}
              idPrefix="hist-net"
            />
          </div>
        </div>

        {/* Bottom State Uptime Strip — distinct height + color per state */}
        <div
          style={{
            height: 58,
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 10,
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 9,
            paddingBottom: 9,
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
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                minWidth: 0,
                overflow: 'hidden',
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
                {truncateText(labels.uptimeStrip ?? 'State timeline', 24)}
              </span>
              <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 7, height: 9, borderRadius: 2, backgroundColor: THEME.emerald }} />
                  <span style={{ fontSize: 10.5, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
                    {truncateText(labels.running ?? 'Running', 14)}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 7, height: 6, borderRadius: 2, backgroundColor: THEME.amber }} />
                  <span style={{ fontSize: 10.5, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
                    {truncateText(labels.starting ?? 'Transition', 14)}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 7, height: 3, borderRadius: 1.5, backgroundColor: THEME.crimson }} />
                  <span style={{ fontSize: 10.5, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
                    {truncateText(labels.offline ?? 'Offline', 14)}
                  </span>
                </div>
              </div>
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
                dir="ltr"
                style={{
                  direction: 'ltr',
                  fontFamily: FONT_MONO,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color:
                    availabilityPct >= 95
                      ? THEME.emerald
                      : availabilityPct >= 75
                        ? THEME.amber
                        : THEME.crimson,
                  whiteSpace: 'nowrap',
                }}
              >
                {formatPercent(availabilityPct, 1)}
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color:
                    availabilityPct >= 95
                      ? THEME.emerald
                      : availabilityPct >= 75
                        ? THEME.amber
                        : THEME.crimson,
                  whiteSpace: 'nowrap',
                }}
              >
                {truncateText(labels.onlineAvailability ?? 'online', 14)}
              </span>
            </div>
          </div>

          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={stripWidth}
            height={stripHeight}
            viewBox={`0 0 ${stripWidth} ${stripHeight}`}
          >
            {stateSegments.length === 0 ? (
              <rect
                x={0}
                y={2}
                width={stripWidth}
                height={stripHeight - 4}
                rx={3}
                ry={3}
                fill={THEME.trackBg}
              />
            ) : (
              stateSegments.map((seg, idx) => {
                const h =
                  seg.kind === 'running'
                    ? stripHeight
                    : seg.kind === 'transition'
                      ? 9
                      : 4;
                const y = (stripHeight - h) / 2;
                return (
                  <rect
                    key={idx}
                    x={(idx * (segWidth + segGap)).toFixed(1)}
                    y={y.toFixed(1)}
                    width={segWidth.toFixed(1)}
                    height={h}
                    rx={2}
                    ry={2}
                    fill={seg.color}
                  />
                );
              })
            )}
          </svg>
        </div>
      </div>
    </CardShell>
  );
}
