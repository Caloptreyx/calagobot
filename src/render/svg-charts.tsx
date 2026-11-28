import { clampPercent, formatPercent } from './format.js';
import { FONT_MONO, FONT_SANS, THEME, getThresholdColor } from './theme.js';

// ---------------------------------------------------------------------------
// 1. RadialGauge — 270° or 360° telemetry arc gauge
// ---------------------------------------------------------------------------

export interface RadialGaugeProps {
  percent: number;
  label: string;
  valueText?: string;
  sublabel?: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
  arcDegrees?: 270 | 360;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
): string {
  const clampedEnd = Math.min(endAngle, startAngle + 359.9);
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, clampedEnd);
  const largeArcFlag = clampedEnd - startAngle <= 180 ? 0 : 1;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function RadialGauge({
  percent,
  label,
  valueText,
  sublabel,
  size = 132,
  strokeWidth = 10,
  color,
  arcDegrees = 270,
}: RadialGaugeProps) {
  const clamped = clampPercent(percent);
  const activeColor = color ?? getThresholdColor(clamped, THEME.cyan);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - strokeWidth - 6;

  const startAngle = arcDegrees === 270 ? -135 : 0;
  const endAngle = startAngle + arcDegrees;
  const activeEnd = startAngle + (arcDegrees * clamped) / 100;

  const trackPath = describeArc(cx, cy, radius, startAngle, endAngle);
  const activePath =
    clamped > 0.4 ? describeArc(cx, cy, radius, startAngle, activeEnd) : null;

  // Subtle calibration ticks along outer perimeter
  const tickCount = arcDegrees === 270 ? 9 : 12;
  const ticks: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (let i = 0; i <= tickCount; i++) {
    if (arcDegrees === 360 && i === tickCount) continue;
    const angle = startAngle + (arcDegrees * i) / tickCount;
    const inner = polarToCartesian(cx, cy, radius + strokeWidth / 2 + 2, angle);
    const outer = polarToCartesian(cx, cy, radius + strokeWidth / 2 + 5, angle);
    ticks.push({ x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y });
  }

  const displayValue = valueText ?? formatPercent(clamped, 1);

  return (
    <div
      style={{
        width: size,
        height: size,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
      >
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1.toFixed(1)}
            y1={t.y1.toFixed(1)}
            x2={t.x2.toFixed(1)}
            y2={t.y2.toFixed(1)}
            stroke="#263550"
            strokeWidth={1.2}
          />
        ))}
        <path
          d={trackPath}
          fill="none"
          stroke={THEME.trackBg}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {activePath ? (
          <path
            d={activePath}
            fill="none"
            stroke={activeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        ) : null}
      </svg>

      {/* Crisp native Takumi typography overlay inside gauge center */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: size,
          height: size,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: arcDegrees === 270 ? 6 : 0,
        }}
      >
        <span
          dir="ltr"
          style={{
            direction: 'ltr',
            fontFamily: FONT_MONO,
            fontSize: size >= 130 ? 22 : 18,
            fontWeight: 700,
            color: THEME.textPrimary,
            lineHeight: 1.1,
          }}
        >
          {displayValue}
        </span>
        <span
          style={{
            fontFamily: FONT_SANS,
            fontSize: 11,
            fontWeight: 700,
            color: activeColor,
            letterSpacing: '0.08em',
            marginTop: 4,
          }}
        >
          {label}
        </span>
        {sublabel ? (
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 10,
              color: THEME.textMuted,
              marginTop: 2,
            }}
          >
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. AreaSparkline — smooth polyline + gradient area + gridlines + current dot
// ---------------------------------------------------------------------------

export interface AreaSparklineProps {
  values: number[];
  width: number;
  height: number;
  color?: string;
  minValue?: number;
  maxValue?: number;
  showGrid?: boolean;
  showDot?: boolean;
  gradientId?: string;
}

function sanitizeSeries(values: number[]): number[] {
  return values.map((v) => (Number.isFinite(v) ? v : 0));
}

function buildCoords(
  values: number[],
  width: number,
  height: number,
  padX: number,
  padTop: number,
  padBottom: number,
  minVal: number,
  maxVal: number,
): Array<{ x: number; y: number }> {
  const usableW = Math.max(1, width - padX * 2);
  const usableH = Math.max(1, height - padTop - padBottom);
  const span = maxVal - minVal <= 0 ? 1 : maxVal - minVal;

  if (values.length === 0) {
    return [];
  }
  if (values.length === 1) {
    const val = values[0] ?? 0;
    const norm = Math.max(0, Math.min(1, (val - minVal) / span));
    const y = padTop + usableH * (1 - norm);
    return [
      { x: padX, y },
      { x: padX + usableW, y },
    ];
  }

  return values.map((val, idx) => {
    const x = padX + (usableW * idx) / (values.length - 1);
    const norm = Math.max(0, Math.min(1, (val - minVal) / span));
    const y = padTop + usableH * (1 - norm);
    return { x, y };
  });
}

function coordsToSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  const first = coords[0];
  if (!first) return '';
  if (coords.length === 1) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  if (coords.length === 2) {
    const second = coords[1]!;
    return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${second.x.toFixed(1)} ${second.y.toFixed(1)}`;
  }

  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const curr = coords[i]!;
    const next = coords[i + 1]!;
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    if (i === 0) {
      d += ` L ${midX.toFixed(1)} ${midY.toFixed(1)}`;
    } else {
      d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
    }
  }
  const last = coords[coords.length - 1]!;
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function AreaSparkline({
  values,
  width,
  height,
  color = THEME.cyan,
  minValue,
  maxValue,
  showGrid = true,
  showDot = true,
  gradientId = 'spark-grad',
}: AreaSparklineProps) {
  const clean = sanitizeSeries(values);
  const padX = 6;
  const padTop = 8;
  const padBottom = 6;

  const computedMin =
    minValue !== undefined ? minValue : clean.length > 0 ? Math.min(0, ...clean) : 0;
  const rawMax = clean.length > 0 ? Math.max(...clean) : 100;
  const computedMax =
    maxValue !== undefined
      ? maxValue
      : rawMax <= computedMin
        ? computedMin + 10
        : rawMax * 1.12;

  const coords = buildCoords(
    clean,
    width,
    height,
    padX,
    padTop,
    padBottom,
    computedMin,
    computedMax,
  );
  const linePath = coordsToSmoothPath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  const baseY = height - padBottom;
  const areaPath =
    first && last && linePath
      ? `${linePath} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';

  const gridYs = [
    padTop,
    padTop + (height - padTop - padBottom) * 0.5,
    height - padBottom,
  ];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.32} />
          <stop offset="100%" stopColor={color} stopOpacity={0.01} />
        </linearGradient>
      </defs>

      {showGrid
        ? gridYs.map((gy, idx) => (
            <line
              key={idx}
              x1={padX}
              y1={gy.toFixed(1)}
              x2={width - padX}
              y2={gy.toFixed(1)}
              stroke={THEME.gridLine}
              strokeWidth={1}
              strokeDasharray={idx === 2 ? undefined : '3 4'}
            />
          ))
        : null}

      {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}
      {linePath ? (
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}

      {showDot && last ? (
        <g>
          <circle
            cx={last.x.toFixed(1)}
            cy={last.y.toFixed(1)}
            r={5.5}
            fill={color}
            fillOpacity={0.25}
          />
          <circle
            cx={last.x.toFixed(1)}
            cy={last.y.toFixed(1)}
            r={3}
            fill={color}
            stroke="#0B0F17"
            strokeWidth={1.2}
          />
        </g>
      ) : null}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// 3. DualSeriesChart — two-line SVG chart with Y/X ticks & legend dots
// ---------------------------------------------------------------------------

export interface ChartSeries {
  label: string;
  values: number[];
  color: string;
  dashed?: boolean;
  area?: boolean;
  currentText?: string;
}

export interface DualSeriesChartProps {
  title: string;
  seriesA: ChartSeries;
  seriesB: ChartSeries;
  width: number;
  height: number;
  maxValue?: number;
  minValue?: number;
  yTickFormatter?: (value: number) => string;
  xLabels?: string[];
  rtl?: boolean;
  idPrefix?: string;
}

export function DualSeriesChart({
  title,
  seriesA,
  seriesB,
  width,
  height,
  maxValue,
  minValue = 0,
  yTickFormatter = (v) => `${Math.round(v)}`,
  xLabels = [],
  rtl = false,
  idPrefix = 'dual',
}: DualSeriesChartProps) {
  const cleanA = sanitizeSeries(seriesA.values);
  const cleanB = sanitizeSeries(seriesB.values);
  const allVals = [...cleanA, ...cleanB];
  const rawMax = allVals.length > 0 ? Math.max(...allVals) : 100;
  const computedMax =
    maxValue !== undefined
      ? maxValue
      : rawMax <= minValue
        ? minValue + 10
        : rawMax * 1.15;

  const yAxisWidth = 54;
  const headerHeight = 26;
  const xAxisHeight = xLabels.length > 0 ? 18 : 0;
  const plotWidth = Math.max(80, width - yAxisWidth - 8);
  const plotHeight = Math.max(48, height - headerHeight - xAxisHeight - 8);

  const padX = 5;
  const padTop = 8;
  const padBottom = 6;

  const coordsA = buildCoords(
    cleanA,
    plotWidth,
    plotHeight,
    padX,
    padTop,
    padBottom,
    minValue,
    computedMax,
  );
  const coordsB = buildCoords(
    cleanB,
    plotWidth,
    plotHeight,
    padX,
    padTop,
    padBottom,
    minValue,
    computedMax,
  );

  const pathA = coordsToSmoothPath(coordsA);
  const pathB = coordsToSmoothPath(coordsB);
  const baseY = plotHeight - padBottom;

  const areaA =
    seriesA.area !== false && coordsA.length >= 2
      ? `${pathA} L ${coordsA[coordsA.length - 1]!.x.toFixed(1)} ${baseY.toFixed(1)} L ${coordsA[0]!.x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';
  const areaB =
    seriesB.area === true && coordsB.length >= 2
      ? `${pathB} L ${coordsB[coordsB.length - 1]!.x.toFixed(1)} ${baseY.toFixed(1)} L ${coordsB[0]!.x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';

  const midVal = minValue + (computedMax - minValue) / 2;
  const yTicks = [computedMax, midVal, minValue];
  const gridYs = [
    padTop,
    padTop + (plotHeight - padTop - padBottom) * 0.5,
    plotHeight - padBottom,
  ];

  const lastA = coordsA[coordsA.length - 1];
  const lastB = coordsB[coordsB.length - 1];

  return (
    <div
      style={{
        width,
        height,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Header + Legend */}
      <div
        style={{
          height: headerHeight,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: THEME.textPrimary,
            letterSpacing: '0.04em',
          }}
        >
          {title}
        </span>

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
          }}
        >
          {[seriesA, seriesB].map((s, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: s.color,
                }}
              />
              <span
                style={{
                  fontSize: 11,
                  color: THEME.textSecondary,
                  fontWeight: 600,
                }}
              >
                {s.label}
              </span>
              {s.currentText ? (
                <span
                  dir="ltr"
                  style={{
                    direction: 'ltr',
                    fontFamily: FONT_MONO,
                    fontSize: 11,
                    fontWeight: 700,
                    color: s.color,
                  }}
                >
                  {s.currentText}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {/* Y-Axis + Plot Area */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'stretch',
          gap: 8,
        }}
      >
        <div
          style={{
            width: yAxisWidth,
            height: plotHeight,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            paddingTop: 2,
            paddingBottom: 2,
            flexShrink: 0,
          }}
        >
          {yTicks.map((tv, idx) => (
            <span
              key={idx}
              dir="ltr"
              style={{
                direction: 'ltr',
                fontFamily: FONT_MONO,
                fontSize: 10,
                color: THEME.textMuted,
              }}
            >
              {yTickFormatter(tv)}
            </span>
          ))}
        </div>

        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={plotWidth}
          height={plotHeight}
          viewBox={`0 0 ${plotWidth} ${plotHeight}`}
        >
          <defs>
            <linearGradient id={`${idPrefix}-a`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={seriesA.color} stopOpacity={0.24} />
              <stop offset="100%" stopColor={seriesA.color} stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={`${idPrefix}-b`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={seriesB.color} stopOpacity={0.18} />
              <stop offset="100%" stopColor={seriesB.color} stopOpacity={0.01} />
            </linearGradient>
          </defs>

          {gridYs.map((gy, idx) => (
            <line
              key={idx}
              x1={padX}
              y1={gy.toFixed(1)}
              x2={plotWidth - padX}
              y2={gy.toFixed(1)}
              stroke={THEME.gridLine}
              strokeWidth={1}
              strokeDasharray={idx === 2 ? undefined : '3 4'}
            />
          ))}

          {areaA ? <path d={areaA} fill={`url(#${idPrefix}-a)`} /> : null}
          {areaB ? <path d={areaB} fill={`url(#${idPrefix}-b)`} /> : null}

          {pathB ? (
            <path
              d={pathB}
              fill="none"
              stroke={seriesB.color}
              strokeWidth={seriesB.dashed ? 1.8 : 2}
              strokeDasharray={seriesB.dashed ? '5 4' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {pathA ? (
            <path
              d={pathA}
              fill="none"
              stroke={seriesA.color}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {lastB ? (
            <circle
              cx={lastB.x.toFixed(1)}
              cy={lastB.y.toFixed(1)}
              r={2.8}
              fill={seriesB.color}
              stroke="#0B0F17"
              strokeWidth={1}
            />
          ) : null}
          {lastA ? (
            <circle
              cx={lastA.x.toFixed(1)}
              cy={lastA.y.toFixed(1)}
              r={3.2}
              fill={seriesA.color}
              stroke="#0B0F17"
              strokeWidth={1.2}
            />
          ) : null}
        </svg>
      </div>

      {/* X-Axis Timestamps */}
      {xLabels.length > 0 ? (
        <div
          dir="ltr"
          style={{
            direction: 'ltr',
            height: xAxisHeight,
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingLeft: rtl ? 0 : yAxisWidth + 8,
            paddingRight: rtl ? yAxisWidth + 8 : 0,
          }}
        >
          {xLabels.map((lbl, idx) => (
            <span
              key={idx}
              style={{
                fontFamily: FONT_MONO,
                fontSize: 10,
                color: THEME.textMuted,
              }}
            >
              {lbl}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. ProgressBar — horizontal bar with dynamic threshold coloring
// ---------------------------------------------------------------------------

export interface ProgressBarProps {
  percent: number;
  width?: number;
  height?: number;
  color?: string;
  healthyColor?: string;
  trackColor?: string;
}

export function ProgressBar({
  percent,
  width = 160,
  height = 8,
  color,
  healthyColor = THEME.cyan,
  trackColor = THEME.trackBg,
}: ProgressBarProps) {
  const clamped = clampPercent(percent);
  const fillColor = color ?? getThresholdColor(clamped, healthyColor);
  const fillWidth = clamped > 0 ? Math.max(height, (width * clamped) / 100) : 0;
  const rx = height / 2;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={rx}
        ry={rx}
        fill={trackColor}
      />
      {fillWidth > 0 ? (
        <rect
          x={0}
          y={0}
          width={Math.min(width, fillWidth).toFixed(1)}
          height={height}
          rx={rx}
          ry={rx}
          fill={fillColor}
        />
      ) : null}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// 5. StackedBar — multi-segment horizontal disk breakdown bar
// ---------------------------------------------------------------------------

export interface StackedBarSegment {
  label: string;
  value: number;
  color: string;
}

export interface StackedBarProps {
  segments: StackedBarSegment[];
  total: number;
  width: number;
  height?: number;
  trackColor?: string;
  clipId?: string;
}

export function StackedBar({
  segments,
  total,
  width,
  height = 18,
  trackColor = THEME.trackBg,
  clipId = 'stacked-bar-clip',
}: StackedBarProps) {
  const safeTotal =
    total > 0
      ? total
      : segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const rx = Math.min(6, height / 2);
  const gap = 2;

  const rects: Array<{ x: number; w: number; color: string }> = [];
  let cursor = 0;

  if (safeTotal > 0) {
    for (const seg of segments) {
      const val = Math.max(0, seg.value);
      if (val <= 0) continue;
      const rawW = (val / safeTotal) * width;
      const segW = Math.min(width - cursor, Math.max(rawW, 3));
      if (segW <= 0) break;
      rects.push({
        x: cursor,
        w: Math.max(1, segW - gap),
        color: seg.color,
      });
      cursor += segW;
      if (cursor >= width) break;
    }
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={width} height={height} rx={rx} ry={rx} />
        </clipPath>
      </defs>
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={rx}
        ry={rx}
        fill={trackColor}
      />
      <g clipPath={`url(#${clipId})`}>
        {rects.map((r, idx) => (
          <rect
            key={idx}
            x={r.x.toFixed(1)}
            y={0}
            width={r.w.toFixed(1)}
            height={height}
            fill={r.color}
          />
        ))}
      </g>
    </svg>
  );
}
