"use client";

import { useMemo, useSyncExternalStore } from "react";
import { BarChart3, Info, PieChart as PieChartIcon } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type PieLabelRenderProps,
  type TooltipContentProps,
} from "recharts";
import type { ChartConfig, StatementExecutionResult } from "@/types";
import {
  PIE_CHART_COLORS,
  resolveChartData,
  type ChartDataPoint,
  type ResolvedChartData,
} from "@/lib/chart-utils";
import { useTheme } from "@/components/ThemeProvider";

interface ResultChartProps {
  result: StatementExecutionResult;
  chart: ChartConfig;
  summary?: string;
  chartId?: string;
  disableAnimation?: boolean;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function truncateCategoryLabel(label: string, maxLen = 16): string {
  if (label.length <= maxLen) return label;
  return `${label.slice(0, maxLen - 1)}…`;
}

function formatYAxisTick(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (Math.abs(value) >= 10_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return value.toLocaleString();
}

function formatPercentage(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) return "0%";
  if (percent < 0.1) return "<0.1%";
  return `${percent.toFixed(1).replace(/\.0$/, "")}%`;
}

interface CustomTooltipProps extends Partial<TooltipContentProps> {
  xLabel: string;
  yLabel: string;
  showPercent?: boolean;
}

function ChartTooltip({
  active,
  payload,
  xLabel,
  yLabel,
  showPercent,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const point = entry?.payload as
    | (ChartDataPoint & { fill?: string; __percent?: number })
    | undefined;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3 py-2 shadow-md text-xs max-w-[260px]">
      <div className="text-[11px] font-medium text-[#6B6B73] dark:text-[#9A9AA6]">
        {xLabel}
      </div>
      <div className="flex items-center gap-1.5 font-semibold text-[#111113] dark:text-[#F4F4F6] break-words">
        {point.fill && (
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: point.fill }}
          />
        )}
        <span>{point.__xLabel}</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[#EFEFED] dark:border-[#27272E] pt-1.5">
        <span className="text-[#5A5A62] dark:text-[#A1A1AA]">{yLabel}</span>
        <span className="font-mono font-semibold tabular-nums text-[#1D4ED8] dark:text-[#60A5FA]">
          {point.__yValue.toLocaleString()}
        </span>
      </div>
      {showPercent && typeof point.__percent === "number" && (
        <div className="mt-1 flex items-center justify-between gap-4 text-[11px]">
          <span className="text-[#6B6B73] dark:text-[#9A9AA6]">Share</span>
          <span className="font-mono font-medium tabular-nums text-[#111113] dark:text-[#F4F4F6]">
            {formatPercentage(point.__percent)}
          </span>
        </div>
      )}
    </div>
  );
}

function BarChartView({
  resolved,
  isDark,
  disableAnimation,
}: {
  resolved: ResolvedChartData;
  isDark: boolean;
  disableAnimation?: boolean;
}) {
  const maxLabelLen = useMemo(
    () =>
      resolved.data.reduce(
        (max, d) => Math.max(max, d.__xLabel.length),
        0
      ),
    [resolved.data]
  );

  const labelByKey = useMemo(
    () => new Map(resolved.data.map((d) => [d.__xKey, d.__xLabel])),
    [resolved.data]
  );

  const angleTicks = resolved.data.length > 5 || maxLabelLen > 14;
  const xTickMaxLen = resolved.data.length > 12 ? 12 : 18;
  const bottomMargin = angleTicks ? 42 : 24;
  const xAxisHeight = angleTicks ? 56 : 30;
  const tickInterval = resolved.data.length > 16 ? "preserveStartEnd" : 0;

  const gridStroke = isDark ? "#27272E" : "#EFEFED";
  const axisStroke = isDark ? "#363640" : "#E5E5E3";
  const tickColor = isDark ? "#A1A1AA" : "#5A5A62";
  const cursorFill = isDark ? "#1F1F24" : "#F3F3F1";
  const barFill = isDark ? "#3B82F6" : "#1D4ED8";

  return (
    <div className="w-full h-[290px] sm:h-[320px]">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={resolved.data}
          margin={{ top: 14, right: 20, left: 16, bottom: bottomMargin }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={gridStroke}
          />
          <XAxis
            dataKey="__xKey"
            interval={tickInterval}
            height={xAxisHeight}
            tickLine={false}
            axisLine={{ stroke: axisStroke }}
            tick={{
              fill: tickColor,
              fontSize: 11,
            }}
            angle={angleTicks ? -25 : 0}
            textAnchor={angleTicks ? "end" : "middle"}
            dy={angleTicks ? 4 : 6}
            tickFormatter={(val: string) =>
              truncateCategoryLabel(
                labelByKey.get(String(val)) ?? String(val),
                xTickMaxLen
              )
            }
            label={{
              value: resolved.xLabel,
              position: "bottom",
              offset: angleTicks ? 22 : 8,
              style: {
                fill: tickColor,
                fontSize: 12,
                fontWeight: 500,
                textAnchor: "middle",
              },
            }}
          />
          <YAxis
            allowDecimals={!resolved.isIntegerSeries}
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{
              fill: tickColor,
              fontSize: 11,
            }}
            tickFormatter={(val: number) => formatYAxisTick(Number(val))}
            label={{
              value: resolved.yLabel,
              angle: -90,
              position: "insideLeft",
              offset: -4,
              style: {
                fill: tickColor,
                fontSize: 12,
                fontWeight: 500,
                textAnchor: "middle",
              },
            }}
          />
          <Tooltip
            cursor={{ fill: cursorFill }}
            content={(props: TooltipContentProps) => (
              <ChartTooltip
                {...props}
                xLabel={resolved.xLabel}
                yLabel={resolved.yLabel}
              />
            )}
          />
          <Bar
            dataKey="__yValue"
            name={resolved.yLabel}
            fill={barFill}
            radius={[6, 6, 0, 0]}
            maxBarSize={56}
            isAnimationActive={disableAnimation ? false : "auto"}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface PieSlicePoint extends ChartDataPoint {
  fill: string;
  __percent: number;
}

function PieChartView({
  resolved,
  isDark,
}: {
  resolved: ResolvedChartData;
  isDark: boolean;
}) {
  const pieData = useMemo<PieSlicePoint[]>(() => {
    const total = resolved.data.reduce((sum, d) => sum + d.__yValue, 0);
    return resolved.data.map((d, idx) => ({
      ...d,
      fill: PIE_CHART_COLORS[idx % PIE_CHART_COLORS.length],
      __percent: total > 0 ? (d.__yValue / total) * 100 : 0,
    }));
  }, [resolved.data]);

  const denseSlices = pieData.length > 8;
  const labelColor = isDark ? "#D4D4D8" : "#3F3F46";
  const labelLineColor = isDark ? "#363640" : "#D4D4D0";
  const sliceStrokeColor = isDark ? "#141417" : "#FFFFFF";

  const renderSliceLabel = (props: PieLabelRenderProps) => {
    const index = typeof props.index === "number" ? props.index : -1;
    const item = pieData[index];
    if (!item || item.__yValue <= 0) return null;
    if (denseSlices && item.__percent < 3) return null;

    const x = typeof props.x === "number" ? props.x : 0;
    const y = typeof props.y === "number" ? props.y : 0;
    const textAnchor =
      props.textAnchor === "start" ||
      props.textAnchor === "end" ||
      props.textAnchor === "middle"
        ? props.textAnchor
        : "middle";

    const shortLabel = truncateCategoryLabel(item.__xLabel, denseSlices ? 10 : 14);
    const pctText = formatPercentage(item.__percent);

    return (
      <text
        x={x}
        y={y}
        textAnchor={textAnchor}
        dominantBaseline="central"
        fill={labelColor}
        fontSize={11}
        fontWeight={500}
      >
        {`${shortLabel} (${pctText})`}
      </text>
    );
  };

  const renderSliceLabelLine = (props: {
    index?: number;
    points?: Array<{ x: number; y: number }>;
  }) => {
    const index = typeof props.index === "number" ? props.index : -1;
    const item = pieData[index];
    const pts = props.points;
    if (!item || item.__yValue <= 0 || !pts || pts.length < 2) {
      return <g />;
    }
    if (denseSlices && item.__percent < 3) {
      return <g />;
    }
    const d = pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`)
      .join("");
    return <path d={d} stroke={labelLineColor} strokeWidth={1} fill="none" />;
  };

  return (
    <div className="space-y-2">
      <div className="w-full h-[260px] sm:h-[290px]">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart margin={{ top: 14, right: 24, left: 24, bottom: 14 }}>
            <Pie
              data={pieData}
              dataKey="__yValue"
              nameKey="__xLabel"
              cx="50%"
              cy="50%"
              outerRadius="66%"
              paddingAngle={pieData.length > 1 ? 1.5 : 0}
              stroke={sliceStrokeColor}
              strokeWidth={1.5}
              label={renderSliceLabel}
              labelLine={renderSliceLabelLine}
              isAnimationActive={false}
            />
            <Tooltip
              content={(props: TooltipContentProps) => (
                <ChartTooltip
                  {...props}
                  xLabel={resolved.xLabel}
                  yLabel={resolved.yLabel}
                  showPercent
                />
              )}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="border-t border-[#EFEFED] dark:border-[#27272E] pt-2.5 px-1.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#3F3F46] dark:text-[#D4D4D8]">
        {pieData.map((item) => (
          <div
            key={item.__xKey}
            className="inline-flex items-center gap-1.5 min-w-0 max-w-full"
            title={`${item.__xLabel}: ${item.__yValue.toLocaleString()} (${formatPercentage(
              item.__percent
            )})`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: item.fill }}
            />
            <span className="font-medium text-[#111113] dark:text-[#F4F4F6] truncate max-w-[160px]">
              {item.__xLabel}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#6B6B73] dark:text-[#9A9AA6]">
              {item.__yValue.toLocaleString()} ({formatPercentage(item.__percent)})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Extensible chart renderer for SQL query results.
 * Supports bar and pie charts and is structured to plug in line views later.
 */
function renderChartByType(
  resolved: ResolvedChartData,
  isDark: boolean,
  disableAnimation?: boolean
) {
  switch (resolved.type) {
    case "pie":
      return <PieChartView resolved={resolved} isDark={isDark} />;
    case "bar":
      return (
        <BarChartView
          resolved={resolved}
          isDark={isDark}
          disableAnimation={disableAnimation}
        />
      );
    case "line":
    default:
      // Bar and pie charts are supported; line chart view can be added here later.
      return (
        <BarChartView
          resolved={resolved}
          isDark={isDark}
          disableAnimation={disableAnimation}
        />
      );
  }
}

export function ResultChart({
  result,
  chart,
  summary,
  chartId,
  disableAnimation,
}: ResultChartProps) {
  const isClient = useIsClient();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const resolved = useMemo(
    () => resolveChartData(result, chart, summary),
    [result, chart, summary]
  );

  if (!result.success || !result.rows) {
    return null;
  }

  if (!resolved.supported) {
    return (
      <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] px-3.5 py-2.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA] flex items-center gap-2">
        <Info className="w-3.5 h-3.5 shrink-0 text-[#6B6B73] dark:text-[#9A9AA6]" />
        <span>Chart unavailable: {resolved.reason}</span>
      </div>
    );
  }

  const isPie = resolved.type === "pie";
  const chartTypeBadge = isPie ? "Pie chart" : "Bar chart";

  return (
    <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
        <div className="flex items-center gap-2 min-w-0">
          {isPie ? (
            <PieChartIcon className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
          ) : (
            <BarChart3 className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
          )}
          <span className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
            {resolved.title}
          </span>
          {resolved.truncatedCategories && (
            <span className="rounded bg-[#FEF3C7] dark:bg-[#78350F]/40 px-1.5 py-0.5 text-[11px] font-medium text-[#92400E] dark:text-[#FBBF24] shrink-0">
              Top {resolved.data.length} of {resolved.totalCategories}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] shrink-0">
          <span className="font-mono">
            {resolved.xKey} → {resolved.yKey}
          </span>
          <span className="rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-1.5 py-0.5 font-medium text-[#5A5A62] dark:text-[#D4D4D8]">
            {chartTypeBadge}
          </span>
        </div>
      </div>

      <div
        className="px-2 sm:px-3 pt-3 pb-2.5 bg-white dark:bg-[#141417]"
        data-queryx-chart={chartId}
      >
        {isClient ? (
          renderChartByType(resolved, isDark, disableAnimation)
        ) : (
          <div className="w-full h-[290px] sm:h-[320px] rounded-lg bg-[#FAFAFA] dark:bg-[#18181C]" />
        )}
      </div>
    </div>
  );
}
