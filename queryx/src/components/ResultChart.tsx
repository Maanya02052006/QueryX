"use client";

import { useMemo, useSyncExternalStore } from "react";
import { BarChart3, Info } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { ChartConfig, StatementExecutionResult } from "@/types";
import {
  resolveChartData,
  type ChartDataPoint,
  type ResolvedChartData,
} from "@/lib/chart-utils";

interface ResultChartProps {
  result: StatementExecutionResult;
  chart: ChartConfig;
  summary?: string;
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

interface CustomTooltipProps extends Partial<TooltipContentProps> {
  xLabel: string;
  yLabel: string;
}

function ChartTooltip({
  active,
  payload,
  xLabel,
  yLabel,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const point = entry?.payload as ChartDataPoint | undefined;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-[#E5E5E3] bg-white px-3 py-2 shadow-md text-xs max-w-[260px]">
      <div className="text-[11px] font-medium text-[#6B6B73]">{xLabel}</div>
      <div className="font-semibold text-[#111113] break-words">
        {point.__xLabel}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[#EFEFED] pt-1.5">
        <span className="text-[#5A5A62]">{yLabel}</span>
        <span className="font-mono font-semibold tabular-nums text-[#1D4ED8]">
          {point.__yValue.toLocaleString()}
        </span>
      </div>
    </div>
  );
}

function BarChartView({ resolved }: { resolved: ResolvedChartData }) {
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

  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <BarChart
        data={resolved.data}
        margin={{ top: 14, right: 20, left: 16, bottom: bottomMargin }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="#EFEFED"
        />
        <XAxis
          dataKey="__xKey"
          interval={tickInterval}
          height={xAxisHeight}
          tickLine={false}
          axisLine={{ stroke: "#E5E5E3" }}
          tick={{
            fill: "#5A5A62",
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
              fill: "#5A5A62",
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
            fill: "#5A5A62",
            fontSize: 11,
          }}
          tickFormatter={(val: number) => formatYAxisTick(Number(val))}
          label={{
            value: resolved.yLabel,
            angle: -90,
            position: "insideLeft",
            offset: -4,
            style: {
              fill: "#5A5A62",
              fontSize: 12,
              fontWeight: 500,
              textAnchor: "middle",
            },
          }}
        />
        <Tooltip
          cursor={{ fill: "#F3F3F1" }}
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
          fill="#1D4ED8"
          radius={[6, 6, 0, 0]}
          maxBarSize={56}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * Extensible chart renderer for SQL query results.
 * Currently renders bar charts and is structured to plug in pie and line views later.
 */
function renderChartByType(resolved: ResolvedChartData) {
  switch (resolved.type) {
    case "bar":
      return <BarChartView resolved={resolved} />;
    case "pie":
    case "line":
    default:
      // Bar chart is supported first; pie and line chart views can be added here later.
      return <BarChartView resolved={resolved} />;
  }
}

export function ResultChart({ result, chart, summary }: ResultChartProps) {
  const isClient = useIsClient();

  const resolved = useMemo(
    () => resolveChartData(result, chart, summary),
    [result, chart, summary]
  );

  if (!result.success || !result.rows) {
    return null;
  }

  if (!resolved.supported) {
    return (
      <div className="rounded-xl border border-[#E5E5E3] bg-[#F8F8F7] px-3.5 py-2.5 text-xs text-[#5A5A62] flex items-center gap-2">
        <Info className="w-3.5 h-3.5 shrink-0 text-[#6B6B73]" />
        <span>Chart unavailable: {resolved.reason}</span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E5E5E3] bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] bg-[#F8F8F7]">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
          <span className="text-[13px] font-semibold text-[#111113] truncate">
            {resolved.title}
          </span>
          {resolved.truncatedCategories && (
            <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-medium text-[#92400E] shrink-0">
              Top {resolved.data.length} of {resolved.totalCategories}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#6B6B73] shrink-0">
          <span className="font-mono">
            {resolved.xKey} → {resolved.yKey}
          </span>
          <span className="rounded-md border border-[#E5E5E3] bg-white px-1.5 py-0.5 font-medium text-[#5A5A62]">
            Bar chart
          </span>
        </div>
      </div>

      <div className="px-2 sm:px-3 pt-3 pb-2 bg-white">
        <div className="w-full h-[290px] sm:h-[320px]">
          {isClient ? (
            renderChartByType(resolved)
          ) : (
            <div className="w-full h-full rounded-lg bg-[#FAFAFA]" />
          )}
        </div>
      </div>
    </div>
  );
}
