import type { ServerState } from '../../calagopus/types.js';
import { CardShell, StatusPill } from '../chrome.js';
import { truncateText } from '../format.js';
import { FONT_MONO, THEME, getServerStateVisual } from '../theme.js';

export const CONSOLE_SNAPSHOT_WIDTH = 1040;
export const CONSOLE_SNAPSHOT_HEIGHT = 640;

export interface AnsiSpan {
  text: string;
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
}

export type AnsiLine = AnsiSpan[];

export interface ConsoleSnapshotLabels {
  title?: string;
  linesShown?: string;
  empty?: string;
  footer?: string;
}

export interface ConsoleSnapshotCardProps {
  serverName: string;
  serverId?: string;
  state: ServerState;
  stateLabel?: string;
  lines: AnsiLine[];
  timestamp?: string;
  lineCountTotal?: number;
  rtl?: boolean;
  labels?: ConsoleSnapshotLabels;
}

const MAX_VISIBLE_LINES = 23;
const MAX_LINE_CHARS = 112;

function truncateAnsiLine(line: AnsiLine, maxChars: number): AnsiLine {
  let remaining = maxChars;
  const result: AnsiLine = [];
  for (const span of line) {
    if (remaining <= 0) break;
    if (span.text.length <= remaining) {
      result.push(span);
      remaining -= span.text.length;
    } else {
      result.push({
        ...span,
        text: `${span.text.slice(0, Math.max(0, remaining - 1))}…`,
      });
      remaining = 0;
    }
  }
  return result;
}

export function ConsoleSnapshotCard(props: ConsoleSnapshotCardProps) {
  const {
    serverName,
    serverId,
    state,
    stateLabel,
    lines,
    timestamp,
    lineCountTotal,
    rtl = false,
    labels = {},
  } = props;

  const stateVis = getServerStateVisual(state);
  const visibleLines = lines.slice(-MAX_VISIBLE_LINES);
  const startLineNumber = Math.max(
    1,
    (lineCountTotal ?? lines.length) - visibleLines.length + 1,
  );

  return (
    <CardShell
      width={CONSOLE_SNAPSHOT_WIDTH}
      height={CONSOLE_SNAPSHOT_HEIGHT}
      accentColor={stateVis.color}
      rtl={rtl}
      footerText={labels.footer ?? THEME.footerText}
      footerMeta={timestamp ?? `STDOUT • ${visibleLines.length} LINES`}
    >
      {/* Terminal Window Chrome */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 12,
          border: `1px solid ${THEME.border}`,
          backgroundColor: THEME.surfaceTerminal,
          overflow: 'hidden',
        }}
      >
        {/* Terminal Titlebar */}
        <div
          style={{
            height: 46,
            paddingLeft: 16,
            paddingRight: 16,
            backgroundColor: THEME.surface,
            borderBottom: `1px solid ${THEME.border}`,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          {/* Traffic-light chrome + Server Title */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'row', gap: 7 }}>
              <div style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#EF4444', opacity: 0.85 }} />
              <div style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#F59E0B', opacity: 0.85 }} />
              <div style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#10B981', opacity: 0.85 }} />
            </div>

            <div
              style={{
                width: 1,
                height: 18,
                backgroundColor: THEME.border,
              }}
            />

            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 700,
                color: THEME.textPrimary,
              }}
            >
              {truncateText(serverName, 36)}
            </span>

            {serverId ? (
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  color: THEME.textMuted,
                }}
              >
                [{serverId}]
              </span>
            ) : null}

            <StatusPill
              label={stateLabel ?? stateVis.defaultLabel}
              color={stateVis.color}
              softBg={stateVis.softBg}
              border={stateVis.border}
              rtl={rtl}
            />
          </div>

          {/* Right Meta: Timestamp + Lines Shown */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {timestamp ? (
              <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: THEME.textSecondary }}>
                {timestamp}
              </span>
            ) : null}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                paddingLeft: 8,
                paddingRight: 8,
                paddingTop: 3,
                paddingBottom: 3,
                borderRadius: 5,
                backgroundColor: THEME.surfaceElevated,
                border: `1px solid ${THEME.border}`,
              }}
            >
              <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: THEME.cyan }}>
                {visibleLines.length} {labels.linesShown ?? 'LINES'}
              </span>
            </div>
          </div>
        </div>

        {/* Terminal Log Viewport (always LTR for console stdout readability) */}
        <div
          dir="ltr"
          style={{
            flex: 1,
            backgroundColor: THEME.surfaceTerminal,
            paddingLeft: 14,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            overflow: 'hidden',
          }}
        >
          {visibleLines.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: THEME.textMuted }}>
                {labels.empty ?? '$ Waiting for console output…'}
              </span>
            </div>
          ) : (
            visibleLines.map((line, lineIdx) => {
              const clipped = truncateAnsiLine(line, MAX_LINE_CHARS);
              const lineNum = startLineNumber + lineIdx;

              return (
                <div
                  key={lineIdx}
                  style={{
                    height: 20,
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {/* Line number gutter */}
                  <span
                    style={{
                      width: 34,
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      color: '#334155',
                      textAlign: 'right',
                      paddingRight: 12,
                      flexShrink: 0,
                    }}
                  >
                    {lineNum}
                  </span>

                  {/* ANSI spans */}
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {clipped.length === 0 ? (
                      <span style={{ fontFamily: FONT_MONO, fontSize: 12.5, color: '#E2E8F0' }}>
                        {' '}
                      </span>
                    ) : (
                      clipped.map((span, spanIdx) => (
                        <span
                          key={spanIdx}
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 12.5,
                            lineHeight: 1.35,
                            color: span.fg ?? '#E2E8F0',
                            backgroundColor: span.bg,
                            fontWeight: span.bold ? 700 : 400,
                            opacity: span.dim ? 0.55 : 1,
                            whiteSpace: 'pre',
                            borderRadius: span.bg ? 2 : 0,
                            paddingLeft: span.bg ? 2 : 0,
                            paddingRight: span.bg ? 2 : 0,
                          }}
                        >
                          {span.text}
                        </span>
                      ))
                    )}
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
