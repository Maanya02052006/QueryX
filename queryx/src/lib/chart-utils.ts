import type {
  ChartConfig,
  ChartType,
  StatementExecutionResult,
} from "@/types";

export interface ChartDataPoint {
  __xKey: string;
  __xLabel: string;
  __yValue: number;
  [key: string]: unknown;
}

export interface ResolvedChartData {
  supported: true;
  type: ChartType;
  title: string;
  xKey: string;
  yKey: string;
  xLabel: string;
  yLabel: string;
  data: ChartDataPoint[];
  totalCategories: number;
  truncatedCategories: boolean;
  isIntegerSeries: boolean;
}

export interface UnsupportedChartData {
  supported: false;
  reason: string;
}

export type ResolvedChartResult = ResolvedChartData | UnsupportedChartData;

const MAX_CHART_CATEGORIES = 40;

export const PIE_CHART_COLORS = [
  "#1D4ED8",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#6366F1",
  "#64748B",
] as const;

const CHART_INTENT_REGEX =
  /\b(?:bar\s*chart|bar\s*graph|barchart|bar\s*plot|bar\s*diagram|column\s*chart|pie\s*chart|pie\s*graph|piechart|donut\s*chart|donut\s*graph|doughnut\s*chart|line\s*chart|line\s*graph|histogram|chart|graph|plot|diagram|visuali[sz]e|visuali[sz]ation)\b/i;

const BAR_INTENT_REGEX =
  /\b(?:bar\s*chart|bar\s*graph|barchart|bar\s*plot|bar\s*diagram|column\s*chart|histogram)\b/i;
const PIE_INTENT_REGEX =
  /\b(?:pie\s*chart|pie\s*graph|piechart|donut\s*chart|donut\s*graph|doughnut\s*chart)\b/i;
const LINE_INTENT_REGEX = /\b(?:line\s*chart|line\s*graph)\b/i;

const ID_LIKE_REGEX = /^(?:id|.*_id|pk_.*)$/i;
const AGGREGATE_Y_NAME_REGEX =
  /(?:count|cnt|total|sum|avg|average|mean|min|max|num|qty|quantity|amount|revenue|sales|price|cost|score|students?|orders?|users?|customers?|items?|value|freq|frequency|pct|percent|ratio)/i;
const CATEGORY_X_NAME_REGEX =
  /(?:address|city|state|country|region|location|zip|postal|category|type|group|dept|department|name|label|title|status|grade|class|gender|role|month|year|day|date|week|quarter)/i;

/**
 * Detect whether the user's natural-language prompt asks for a graphical chart.
 * Recognizes explicit bar/pie/line chart requests and defaults generic requests to "bar".
 */
export function detectChartRequest(prompt: string): ChartConfig | null {
  const trimmed = prompt.trim();
  if (!trimmed || !CHART_INTENT_REGEX.test(trimmed)) {
    return null;
  }

  const candidates: Array<{ type: ChartType; index: number }> = [];
  const collectLastIndex = (regex: RegExp, chartType: ChartType) => {
    const globalRegex = new RegExp(regex.source, "gi");
    let match: RegExpExecArray | null;
    let lastIdx = -1;
    while ((match = globalRegex.exec(trimmed)) !== null) {
      lastIdx = match.index;
    }
    if (lastIdx !== -1) {
      candidates.push({ type: chartType, index: lastIdx });
    }
  };

  collectLastIndex(BAR_INTENT_REGEX, "bar");
  collectLastIndex(PIE_INTENT_REGEX, "pie");
  collectLastIndex(LINE_INTENT_REGEX, "line");

  let type: ChartType = "bar";
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.index - a.index);
    type = candidates[0].type;
  }

  return { type };
}

/**
 * Merge optional LLM-supplied chart metadata with deterministic prompt detection.
 */
export function mergeChartConfigs(
  llmChart?: Partial<ChartConfig> | null,
  promptChart?: ChartConfig | null
): ChartConfig | undefined {
  if (!llmChart && !promptChart) return undefined;

  const rawType =
    promptChart?.type === "pie" || promptChart?.type === "line"
      ? promptChart.type
      : llmChart?.type ?? promptChart?.type ?? "bar";
  const type: ChartType =
    rawType === "bar" || rawType === "pie" || rawType === "line"
      ? rawType
      : "bar";

  return {
    type,
    title: llmChart?.title?.trim() || promptChart?.title?.trim() || undefined,
    xAxisKey: llmChart?.xAxisKey?.trim() || promptChart?.xAxisKey?.trim() || undefined,
    yAxisKey: llmChart?.yAxisKey?.trim() || promptChart?.yAxisKey?.trim() || undefined,
    xAxisLabel:
      llmChart?.xAxisLabel?.trim() || promptChart?.xAxisLabel?.trim() || undefined,
    yAxisLabel:
      llmChart?.yAxisLabel?.trim() || promptChart?.yAxisLabel?.trim() || undefined,
  };
}

/**
 * Parse numbers cleanly, including numeric strings returned by MySQL2
 * (e.g., BIGINT / COUNT(*) / DECIMAL with bigNumberStrings enabled).
 */
export function parseNumericValue(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === "bigint") {
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : null;
    }
  }
  return null;
}

/**
 * Format raw SQL column identifiers (e.g. `student_count`, `COUNT(*)`) into readable labels.
 */
export function formatColumnLabel(columnName: string): string {
  const trimmed = columnName.trim();
  if (!trimmed) return "Value";

  if (/^count\s*\(\s*\*\s*\)$/i.test(trimmed)) {
    return "Count";
  }

  const funcMatch = trimmed.match(
    /^(count|sum|avg|min|max)\s*\(\s*(?:distinct\s+)?`?([A-Za-z0-9_.*]+)`?\s*\)$/i
  );
  if (funcMatch) {
    const fn = funcMatch[1].toUpperCase();
    const inner = funcMatch[2] === "*" ? "" : ` ${formatColumnLabel(funcMatch[2])}`;
    const fnLabel =
      fn === "AVG"
        ? "Average"
        : fn === "SUM"
        ? "Total"
        : fn === "COUNT"
        ? "Count"
        : fn.charAt(0) + fn.slice(1).toLowerCase();
    return `${fnLabel}${inner}`.trim();
  }

  return trimmed
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatCategoryValue(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : "(Empty)";
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

interface ColumnProfile {
  name: string;
  nonNullCount: number;
  numericCount: number;
  isNumeric: boolean;
  isIdLike: boolean;
  isAggregateY: boolean;
  isCategoryX: boolean;
}

function profileColumns(
  columns: string[],
  rows: Record<string, unknown>[]
): ColumnProfile[] {
  return columns.map((name) => {
    let nonNullCount = 0;
    let numericCount = 0;

    for (const row of rows) {
      const val = row[name];
      if (val !== null && val !== undefined && val !== "") {
        nonNullCount++;
        if (parseNumericValue(val) !== null) {
          numericCount++;
        }
      }
    }

    const isNumeric =
      nonNullCount > 0 && numericCount > 0 && numericCount >= nonNullCount * 0.8;

    return {
      name,
      nonNullCount,
      numericCount,
      isNumeric,
      isIdLike: ID_LIKE_REGEX.test(name),
      isAggregateY: AGGREGATE_Y_NAME_REGEX.test(name),
      isCategoryX: CATEGORY_X_NAME_REGEX.test(name),
    };
  });
}

function findMatchingColumn(
  columns: string[],
  candidate?: string
): string | undefined {
  if (!candidate) return undefined;
  const exact = columns.find((c) => c === candidate);
  if (exact) return exact;
  const lower = candidate.toLowerCase();
  return columns.find((c) => c.toLowerCase() === lower);
}

/**
 * Automatically resolve X-axis (category) and Y-axis (numeric count/value) columns
 * and build chart-ready data points from live SQL execution results.
 */
export function resolveChartData(
  result: StatementExecutionResult,
  config?: ChartConfig | null,
  fallbackSummary?: string
): ResolvedChartResult {
  if (!result.success) {
    return {
      supported: false,
      reason: "Query failed, so no chart could be generated.",
    };
  }

  const rows = result.rows ?? [];
  const columns =
    result.columns && result.columns.length > 0
      ? result.columns
      : rows.length > 0
      ? Object.keys(rows[0])
      : [];

  if (rows.length === 0) {
    return {
      supported: false,
      reason: "Query returned 0 rows, so there is no data to plot.",
    };
  }

  const chartType: ChartType = config?.type ?? "bar";

  if (columns.length < 2) {
    const noun =
      chartType === "pie"
        ? "A pie chart"
        : chartType === "line"
        ? "A line chart"
        : "A bar chart";
    return {
      supported: false,
      reason: `${noun} requires at least one category column and one numeric value column.`,
    };
  }

  const profiles = profileColumns(columns, rows);
  const profileMap = new Map(profiles.map((p) => [p.name, p]));

  // 1. Resolve Y-axis (numeric count/value column)
  let yKey = findMatchingColumn(columns, config?.yAxisKey);
  if (yKey && !profileMap.get(yKey)?.isNumeric) {
    yKey = undefined;
  }

  if (!yKey) {
    const numericCandidates = profiles.filter((p) => p.isNumeric);
    if (numericCandidates.length === 0) {
      return {
        supported: false,
        reason:
          "Could not find a numeric column (such as count, total, or amount) to plot on the Y-axis.",
      };
    }

    numericCandidates.sort((a, b) => {
      const score = (p: ColumnProfile) => {
        let s = 0;
        if (!p.isIdLike) s += 100;
        if (p.isAggregateY) s += 50;
        if (!p.isCategoryX) s += 10;
        return s;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      // Tie-breaker: prefer rightmost column (typical `SELECT category, COUNT(*)`)
      return columns.indexOf(b.name) - columns.indexOf(a.name);
    });

    yKey = numericCandidates[0].name;
  }

  // 2. Resolve X-axis (category/address column)
  let xKey = findMatchingColumn(columns, config?.xAxisKey);
  if (xKey === yKey) {
    xKey = undefined;
  }

  if (!xKey) {
    const xCandidates = profiles.filter((p) => p.name !== yKey);
    if (xCandidates.length === 0) {
      return {
        supported: false,
        reason: "Could not find a category column to plot on the X-axis.",
      };
    }

    xCandidates.sort((a, b) => {
      const score = (p: ColumnProfile) => {
        let s = 0;
        if (!p.isNumeric) s += 100;
        if (p.isCategoryX) s += 50;
        if (!p.isIdLike) s += 20;
        return s;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      // Tie-breaker: prefer leftmost column
      return columns.indexOf(a.name) - columns.indexOf(b.name);
    });

    xKey = xCandidates[0].name;
  }

  // 3. Build chart data points dynamically from returned rows
  const points: ChartDataPoint[] = [];
  const labelCounts = new Map<string, number>();
  for (const row of rows) {
    const numericVal = parseNumericValue(row[yKey]);
    if (numericVal === null) continue;
    const xLabel = formatCategoryValue(row[xKey]);
    const seen = labelCounts.get(xLabel) ?? 0;
    labelCounts.set(xLabel, seen + 1);
    const xKeyUnique = seen === 0 ? xLabel : `${xLabel}__${seen + 1}`;
    points.push({
      ...row,
      __xKey: xKeyUnique,
      __xLabel: xLabel,
      __yValue: numericVal,
    });
  }

  if (points.length === 0) {
    return {
      supported: false,
      reason: `Column "${yKey}" did not contain plottable numeric values.`,
    };
  }

  const totalCategories = points.length;
  const truncatedCategories = totalCategories > MAX_CHART_CATEGORIES;
  const data = truncatedCategories
    ? points.slice(0, MAX_CHART_CATEGORIES)
    : points;

  if (chartType === "pie") {
    if (data.some((d) => d.__yValue < 0)) {
      return {
        supported: false,
        reason: "A pie chart requires non-negative numeric values.",
      };
    }
    const totalSum = data.reduce((sum, d) => sum + d.__yValue, 0);
    if (totalSum <= 0) {
      return {
        supported: false,
        reason:
          "A pie chart requires positive numeric values with a non-zero total.",
      };
    }
  }

  const isIntegerSeries = data.every((d) => Number.isInteger(d.__yValue));
  const xLabel = config?.xAxisLabel || formatColumnLabel(xKey);
  const yLabel = config?.yAxisLabel || formatColumnLabel(yKey);
  const title =
    config?.title ||
    (fallbackSummary && fallbackSummary.trim().length > 0
      ? fallbackSummary.trim()
      : `${yLabel} by ${xLabel}`);

  return {
    supported: true,
    type: chartType,
    title,
    xKey,
    yKey,
    xLabel,
    yLabel,
    data,
    totalCategories,
    truncatedCategories,
    isIntegerSeries,
  };
}
