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
      label: labels.trash ?? 'Trash',
      value: trashBytes,
      color: '#525A65',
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

  const kpiItems = [
    {
      label: truncateText(labels.used ?? 'Used', 12),
      value: formatBytes(usedBytes, 1),
      color: accentColor,
    },
    {
      label: truncateText(labels.limit ?? 'Limit', 12),
      value: limitBytes > 0 ? formatBytes(limitBytes, 1) : (labels.unlimited ?? '∞'),
      color: THEME.textPrimary,
    },
    {
      label: truncateText(labels.trash ?? 'Trash', 12),
      value: formatBytes(trashBytes, 1),
      color: THEME.textSecondary,
    },
  ];

  return (
    <CardShell
      width={DISK_USAGE_WIDTH}
      height={DISK_USAGE_HEIGHT}
      accentColor={accentColor}
      rtl={rtl}
      footerText={labels.footer}
      footerMeta={timestamp}
    >
      {/* Header Row */}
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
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
              }}
            >
              {truncateText(serverName, 28)}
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
            <MetaTag text={truncateText(path, 22)} mono accent={THEME.cyan} />
          </div>
          <span style={{ fontSize: 12, color: THEME.textSecondary, whiteSpace: 'nowrap' }}>
            {truncateText(labels.title ?? 'Disk usage and largest paths', 56)}
          </span>
        </div>

        {/* Unified Summary Strip (replaces 3 separate boxes) */}
        <div
          style={{
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.border}`,
            borderRadius: 8,
            paddingLeft: 14,
            paddingRight: 14,
            paddingTop: 7,
            paddingBottom: 7,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            flexShrink: 0,
          }}
        >
          {kpiItems.map((item, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
              }}
            >
              {idx > 0 ? (
                <div
                  style={{
                    width: 1,
                    height: 26,
                    backgroundColor: THEME.borderSubtle,
                  }}
                />
              ) : null}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: 1,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 500, color: THEME.textMuted, whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: item.color,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Stacked Breakdown Bar Panel */}
      <div
        style={{
          height: 68,
          backgroundColor: THEME.surface,
          border: `1px solid ${THEME.border}`,
          borderRadius: 10,
          paddingLeft: 16,
          paddingRight: 16,
          paddingTop: 10,
          paddingBottom: 10,
          marginBottom: 12,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flexShrink: 0,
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
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: THEME.textSecondary,
              whiteSpace: 'nowrap',
            }}
          >
            {truncateText(labels.breakdown ?? 'Capacity distribution', 36)}
          </span>
          <span
            dir="ltr"
            style={{
              direction: 'ltr',
              fontFamily: FONT_MONO,
              fontSize: 12,
              fontWeight: 600,
              color: accentColor,
              whiteSpace: 'nowrap',
            }}
          >
            {limitBytes > 0
              ? `${formatPercent(usedPct, 1)} (${formatBytes(usedBytes, 1)} / ${formatBytes(limitBytes, 1)})`
              : formatBytes(usedBytes, 1)}
          </span>
        </div>

        <StackedBar
          segments={segments}
          total={baseTotal}
          width={872}
          height={15}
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
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 13.5, color: THEME.textMuted }}>
              {labels.empty ?? 'Directory is empty.'}
            </span>
          </div>
        ) : (
          rows.map((pair, rowIdx) => (
            <div
              key={rowIdx}
              style={{
                flex: 1,
                maxHeight: 68,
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
                      backgroundColor: THEME.surface,
                      border: `1px solid ${THEME.border}`,
                      borderRadius: 9,
                      paddingLeft: 12,
                      paddingRight: 12,
                      paddingTop: 9,
                      paddingBottom: 9,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      boxSizing: 'border-box',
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
                          gap: 7,
                          minWidth: 0,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 2,
                            backgroundColor: color,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 9.5,
                            fontWeight: 600,
                            color: entry.isDirectory ? THEME.cyan : THEME.textMuted,
                            backgroundColor: THEME.surfaceElevated,
                            borderRadius: 4,
                            paddingLeft: 5,
                            paddingRight: 5,
                            paddingTop: 1,
                            paddingBottom: 1,
                            flexShrink: 0,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.isDirectory ? (labels.dirTag ?? 'DIR') : (labels.fileTag ?? 'FILE')}
                        </span>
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
                          {truncateText(entry.name, 25)}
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
                          {formatBytes(entry.sizeBytes, 1)}
                        </span>
                        <span
                          dir="ltr"
                          style={{
                            direction: 'ltr',
                            fontFamily: FONT_MONO,
                            fontSize: 11,
                            color: THEME.textMuted,
                            width: 42,
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatPercent(sharePct, 1)}
                        </span>
                      </div>
                    </div>

                    <ProgressBar
                      percent={sharePct}
                      width={421}
                      height={4}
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
