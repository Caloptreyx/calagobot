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
      footerText={labels.footer}
    >
      {/* Terminal Surface */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 10,
          border: `1px solid ${THEME.border}`,
          backgroundColor: THEME.surfaceTerminal,
          overflow: 'hidden',
        }}
      >
        {/* Clean Terminal Header (no decorative traffic lights) */}
        <div
          style={{
            height: 44,
            paddingLeft: 16,
            paddingRight: 16,
            backgroundColor: THEME.surface,
            borderBottom: `1px solid ${THEME.border}`,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexShrink: 0,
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
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 700,
                color: THEME.textPrimary,
                whiteSpace: 'nowrap',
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
                  fontSize: 11.5,
                  color: THEME.textMuted,
                  whiteSpace: 'nowrap',
                }}
              >
                {serverId}
              </span>
            ) : null}
          </div>

          {/* Right Meta: Timestamp + Lines Shown */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              flexShrink: 0,
            }}
          >
            {timestamp ? (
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
                {timestamp}
              </span>
            ) : null}
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                fontWeight: 600,
                color: THEME.textSecondary,
                whiteSpace: 'nowrap',
              }}
            >
              {visibleLines.length} {labels.linesShown ?? 'lines'}
            </span>
          </div>
        </div>

        {/* Terminal Log Viewport (always LTR, preserves ANSI colors & text verbatim) */}
        <div
          dir="ltr"
          style={{
            direction: 'ltr',
            flex: 1,
            backgroundColor: THEME.surfaceTerminal,
            paddingLeft: 14,
            paddingRight: 16,
            paddingTop: 12,
            paddingBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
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
                {labels.empty ?? 'No console output yet.'}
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
                      width: 36,
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      color: '#4B5563',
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
                      <span style={{ fontFamily: FONT_MONO, fontSize: 12.5, color: '#E5E7EB' }}>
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
                            color: span.fg ?? '#E5E7EB',
                            backgroundColor: span.bg,
                            fontWeight: span.bold ? 700 : 400,
                            opacity: span.dim ? 0.55 : 1,
                            whiteSpace: 'pre',
                            borderRadius: span.bg ? 2 : 0,
                            paddingLeft: span.bg ? 3 : 0,
                            paddingRight: span.bg ? 3 : 0,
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
