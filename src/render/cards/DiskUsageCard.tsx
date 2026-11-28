import { CardShell, MetaTag } from '../chrome.js';
import { clampPercent, formatBytes, formatPercent, truncateText } from '../format.js';
import { ProgressBar, StackedBar, type StackedBarSegment } from '../svg-charts.js';
import { FONT_MONO, THEME, getThresholdColor } from '../theme.js';

export const DISK_USAGE_WIDTH = 960;
export const DISK_USAGE_HEIGHT = 520;

export interface DiskUsageEntry {
  name: string;
  sizeBytes: number;
  isDirectory?: boolean;
}

export interface DiskUsageLabels {
  title?: string;
  used?: string;
  limit?: string;
  trash?: string;
  unlimited?: string;
  breakdown?: string;
  dirTag?: string;
  fileTag?: string;
  empty?: string;
  footer?: string;
}

export interface DiskUsageCardProps {
  serverName: string;
  serverId?: string;
  path?: string;
  usedBytes: number;
  /** Disk limit in bytes (0 = unlimited). */
  limitBytes: number;
  trashBytes?: number;
  entries: DiskUsageEntry[];
  timestamp?: string;
  rtl?: boolean;
  labels?: DiskUsageLabels;
}

export function DiskUsageCard(props: DiskUsageCardProps) {
  const {
    serverName,
    serverId,
    path = '/',
    usedBytes,
    limitBytes,
    trashBytes = 0,
    entries,
    timestamp,
    rtl = false,
    labels = {},
  } = props;

  const sortedEntries = [...entries]
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 8);

  const usedPct =
    limitBytes > 0 ? clampPercent((usedBytes / limitBytes) * 100) : 0;
  const accentColor =
    limitBytes > 0 ? getThresholdColor(usedPct, THEME.cyan) : THEME.cyan;

  const baseTotal = Math.max(
    limitBytes > 0 ? limitBytes : usedBytes + trashBytes,
    sortedEntries.reduce((s, e) => s + Math.max(0, e.sizeBytes), 0) + trashBytes,
    1,
  );
  const shareDenom = Math.max(usedBytes, 1);

  const segments: StackedBarSegment[] = sortedEntries.map((entry, idx) => ({
    label: entry.name,
    value: Math.max(0, entry.sizeBytes),
    color: THEME.segmentPalette[idx % THEME.segmentPalette.length] ?? THEME.cyan,
  }));

  if (trashBytes > 0) {
    segments.push({
      label: labels.trash ?? 'TRASH',
      value: trashBytes,
      color: '#475569',
    });
  }

  const rows: Array<Array<{ entry: DiskUsageEntry; color: string; index: number }>> = [];
  for (let i = 0; i < sortedEntries.length; i += 2) {
    const pair: Array<{ entry: DiskUsageEntry; color: string; index: number }> = [];
    const first = sortedEntries[i];
    if (first) {
      pair.push({
        entry: first,
        color: THEME.segmentPalette[i % THEME.segmentPalette.length] ?? THEME.cyan,
        index: i,
      });
    }
    const second = sortedEntries[i + 1];
    if (second) {
      pair.push({
        entry: second,
        color: THEME.segmentPalette[(i + 1) % THEME.segmentPalette.length] ?? THEME.cyan,
        index: i + 1,
      });
    }
    rows.push(pair);
  }

  return (
    <CardShell
      width={DISK_USAGE_WIDTH}
      height={DISK_USAGE_HEIGHT}
      accentColor={accentColor}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp}
    >
      {/* Header Row */}
      <div
        style={{
          height: 64,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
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
                fontSize: 21,
                fontWeight: 700,
                color: THEME.textPrimary,
                letterSpacing: '-0.015em',
              }}
            >
              {truncateText(serverName, 30)}
            </span>
            {serverId ? <MetaTag text={serverId} mono /> : null}
            <MetaTag text={truncateText(path, 22)} mono accent={THEME.cyan} />
          </div>
          <span style={{ fontSize: 12, color: THEME.textSecondary }}>
            {labels.title ?? 'STORAGE ALLOCATION & DIRECTORY BREAKDOWN'}
          </span>
        </div>

        {/* Summary KPI Pills */}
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
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 8,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
            }}
          >
            <span style={{ fontSize: 9.5, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
              {labels.used ?? 'USED'}
            </span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 700, color: accentColor }}>
              {formatBytes(usedBytes, 1)}
            </span>
          </div>

          <div
            style={{
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 8,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
            }}
          >
            <span style={{ fontSize: 9.5, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
              {labels.limit ?? 'LIMIT'}
            </span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 700, color: THEME.textPrimary }}>
              {limitBytes > 0 ? formatBytes(limitBytes, 1) : (labels.unlimited ?? '∞')}
            </span>
          </div>

          <div
            style={{
              backgroundColor: THEME.surface,
              border: `1px solid ${THEME.border}`,
              borderRadius: 8,
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 6,
              paddingBottom: 6,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
            }}
          >
            <span style={{ fontSize: 9.5, fontWeight: 700, color: THEME.textMuted, letterSpacing: '0.07em' }}>
              {labels.trash ?? 'TRASH'}
            </span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 700, color: THEME.textSecondary }}>
              {formatBytes(trashBytes, 1)}
            </span>
          </div>
        </div>
      </div>

      {/* Stacked Breakdown Bar Panel */}
      <div
        style={{
          height: 76,
          backgroundColor: THEME.surface,
          border: `1px solid ${THEME.border}`,
          borderRadius: 12,
          paddingLeft: 16,
          paddingRight: 16,
          paddingTop: 11,
          paddingBottom: 11,
          marginBottom: 14,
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
            {labels.breakdown ?? 'CAPACITY DISTRIBUTION'}
          </span>
          <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: accentColor }}>
            {limitBytes > 0
              ? `${formatPercent(usedPct, 1)} (${formatBytes(usedBytes, 1)} / ${formatBytes(limitBytes, 1)})`
              : formatBytes(usedBytes, 1)}
          </span>
        </div>

        <StackedBar
          segments={segments}
          total={baseTotal}
          width={874}
          height={18}
          clipId="disk-usage-stack"
        />
      </div>

      {/* Top 8 Entries in 2×4 Grid */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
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
              {labels.empty ?? 'Directory is empty.'}
            </span>
          </div>
        ) : (
          rows.map((pair, rowIdx) => (
            <div
              key={rowIdx}
              style={{
                height: 63,
                display: 'flex',
                flexDirection: 'row',
                gap: 12,
              }}
            >
              {pair.map(({ entry, color, index }) => {
                const sharePct = clampPercent((entry.sizeBytes / shareDenom) * 100);

                return (
                  <div
                    key={`${entry.name}-${index}`}
                    style={{
                      width: 447,
                      height: 63,
                      backgroundColor: THEME.surface,
                      border: `1px solid ${THEME.border}`,
                      borderRadius: 10,
                      paddingLeft: 12,
                      paddingRight: 12,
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
                            borderRadius: 3,
                            backgroundColor: color,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 9.5,
                            fontWeight: 700,
                            color: entry.isDirectory ? THEME.cyan : THEME.textMuted,
                            backgroundColor: THEME.surfaceElevated,
                            border: `1px solid ${THEME.borderSubtle}`,
                            borderRadius: 4,
                            paddingLeft: 5,
                            paddingRight: 5,
                            paddingTop: 1,
                            paddingBottom: 1,
                            flexShrink: 0,
                          }}
                        >
                          {entry.isDirectory ? (labels.dirTag ?? 'DIR') : (labels.fileTag ?? 'FILE')}
                        </span>
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: THEME.textPrimary,
                          }}
                        >
                          {truncateText(entry.name, 26)}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 12,
                            fontWeight: 700,
                            color: THEME.textPrimary,
                          }}
                        >
                          {formatBytes(entry.sizeBytes, 1)}
                        </span>
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 11,
                            color: THEME.textMuted,
                            width: 42,
                            textAlign: rtl ? 'left' : 'right',
                          }}
                        >
                          {formatPercent(sharePct, 1)}
                        </span>
                      </div>
                    </div>

                    <ProgressBar
                      percent={sharePct}
                      width={423}
                      height={5}
                      color={color}
                    />
                  </div>
                );
              })}

              {pair.length === 1 ? <div style={{ width: 447 }} /> : null}
            </div>
          ))
        )}
      </div>
    </CardShell>
  );
}
