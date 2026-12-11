import type {
  DataInsights,
  InsightFinding,
  StatementExecutionResult,
} from "@/types";
import { parseNumericValue } from "@/lib/chart-utils";

const ID_COLUMN_REGEX = /^(?:id|.*_id|pk_.*)$/i;
const ISO_OR_SQL_DATE_REGEX =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export interface NumericColumnStats {
  name: string;
  kind: "numeric";
  isIdLike: boolean;
  nonNullCount: number;
  nullCount: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
  minLabel?: string;
  maxLabel?: string;
  shares?: Array<{ label: string; value: number; percentage: number }>;
}

export interface DateColumnStats {
  name: string;
  kind: "date";
  nonNullCount: number;
  nullCount: number;
  distinctCount: number;
  earliest: string;
  latest: string;
}

export interface TextColumnStats {
  name: string;
  kind: "text";
  nonNullCount: number;
  nullCount: number;
  distinctCount: number;
  topValues: Array<{ value: string; count: number; percentage: number }>;
}

export type ColumnStats =
  | NumericColumnStats
  | DateColumnStats
  | TextColumnStats;

export interface DatasetProfile {
  rowCount: number;
  totalReturned: number;
  truncated: boolean;
  columns: string[];
  columnStats: ColumnStats[];
  sampleRows: Record<string, unknown>[];
}

function formatShortNumber(n: number): number {
  if (!Number.isFinite(n)) return n;
  return Number.isInteger(n) ? n : Number(n.toFixed(4));
}

function formatCellText(val: unknown, maxLen = 80): string {
  if (val === null || val === undefined) return "NULL";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  const trimmed = str.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function parseDateTimestamp(val: unknown): { ts: number; raw: string } | null {
  if (val instanceof Date) {
    const ts = val.getTime();
    return Number.isNaN(ts) ? null : { ts, raw: val.toISOString() };
  }
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!ISO_OR_SQL_DATE_REGEX.test(trimmed)) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return { ts: parsed, raw: trimmed };
}

/**
 * Deterministic insight summary for valid queries that return 0 rows.
 * Avoids calling the LLM API unnecessarily on empty datasets.
 */
export function buildEmptyResultInsights(sql: string): DataInsights {
  const isSelect = /^\s*(?:with|select)\b/i.test(sql);
  return {
    summary: isSelect
      ? "The query executed successfully and returned 0 matching rows."
      : "The statement executed successfully and returned an empty result set (0 rows).",
    keyFindings: [
      {
        label: "Rows Returned",
        value: "0",
        detail: "No matching records",
      },
      {
        label: "Status",
        value: "Empty Result",
        detail: "Query ran without errors",
      },
    ],
    observations: [
      "No records matched the current query conditions in the database.",
      "If you expected data, verify the table contains rows or relax any WHERE / HAVING filters.",
    ],
    generatedAt: Date.now(),
    isEmptyResult: true,
  };
}

/**
 * Compute exact column-level statistics across all returned rows so the AI
 * only cites verified totals, averages, extremes, date spans, and shares.
 */
export function computeDatasetProfile(
  result: StatementExecutionResult
): DatasetProfile {
  const rows = result.rows ?? [];
  const columns =
    result.columns && result.columns.length > 0
      ? result.columns
      : rows.length > 0
      ? Object.keys(rows[0])
      : [];

  const rowCount = rows.length;
  const totalReturned = result.totalReturned ?? rowCount;
  const truncated = Boolean(result.truncated);

  // Identify a primary label column (first non-numeric, non-id text column if available)
  const labelColumn = columns.find((col) => {
    let nonNull = 0;
    let numeric = 0;
    for (const row of rows) {
      const val = row[col];
      if (val !== null && val !== undefined && val !== "") {
        nonNull++;
        if (parseNumericValue(val) !== null) numeric++;
      }
    }
    return nonNull > 0 && numeric < nonNull * 0.5 && !ID_COLUMN_REGEX.test(col);
  });

  const columnStats: ColumnStats[] = columns.map((col) => {
    let nonNullCount = 0;
    let nullCount = 0;
    let numericCount = 0;
    let dateCount = 0;

    for (const row of rows) {
      const val = row[col];
      if (val === null || val === undefined || val === "") {
        nullCount++;
        continue;
      }
      nonNullCount++;
      if (parseNumericValue(val) !== null) {
        numericCount++;
      } else if (parseDateTimestamp(val) !== null) {
        dateCount++;
      }
    }

    const isNumeric =
      nonNullCount > 0 && numericCount >= Math.ceil(nonNullCount * 0.8);
    const isDate =
      !isNumeric &&
      nonNullCount > 0 &&
      dateCount >= Math.ceil(nonNullCount * 0.8);

    if (isNumeric) {
      const isIdLike = ID_COLUMN_REGEX.test(col);
      let sum = 0;
      let count = 0;
      let min = Infinity;
      let max = -Infinity;
      let minLabel: string | undefined;
      let maxLabel: string | undefined;
      let hasNegative = false;
      const rawEntries: Array<{ label: string; value: number }> = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const num = parseNumericValue(row[col]);
        if (num === null) continue;
        sum += num;
        count++;
        if (num < 0) hasNegative = true;

        const rowLabel =
          labelColumn && labelColumn !== col
            ? formatCellText(row[labelColumn], 60)
            : `Row ${i + 1}`;

        if (num < min) {
          min = num;
          minLabel = labelColumn && labelColumn !== col ? rowLabel : undefined;
        }
        if (num > max) {
          max = num;
          maxLabel = labelColumn && labelColumn !== col ? rowLabel : undefined;
        }

        if (rawEntries.length < 15 && labelColumn && labelColumn !== col) {
          rawEntries.push({ label: rowLabel, value: num });
        }
      }

      const shares =
        !isIdLike && !hasNegative && sum > 0 && rows.length <= 20 && rawEntries.length > 1
          ? [...rawEntries]
              .sort((a, b) => b.value - a.value)
              .slice(0, 8)
              .map((entry) => ({
                label: entry.label,
                value: formatShortNumber(entry.value),
                percentage: Number(((entry.value / sum) * 100).toFixed(1)),
              }))
          : undefined;

      return {
        name: col,
        kind: "numeric",
        isIdLike,
        nonNullCount,
        nullCount,
        sum: formatShortNumber(sum),
        avg: count > 0 ? formatShortNumber(sum / count) : 0,
        min: count > 0 ? formatShortNumber(min) : 0,
        max: count > 0 ? formatShortNumber(max) : 0,
        minLabel,
        maxLabel,
        shares,
      };
    }

    if (isDate) {
      let earliestTs = Infinity;
      let latestTs = -Infinity;
      let earliest = "";
      let latest = "";
      const distinct = new Set<string>();

      for (const row of rows) {
        const parsed = parseDateTimestamp(row[col]);
        if (!parsed) continue;
        distinct.add(parsed.raw);
        if (parsed.ts < earliestTs) {
          earliestTs = parsed.ts;
          earliest = parsed.raw;
        }
        if (parsed.ts > latestTs) {
          latestTs = parsed.ts;
          latest = parsed.raw;
        }
      }

      return {
        name: col,
        kind: "date",
        nonNullCount,
        nullCount,
        distinctCount: distinct.size,
        earliest,
        latest,
      };
    }

    const freq = new Map<string, number>();
    for (const row of rows) {
      const val = row[col];
      if (val === null || val === undefined || val === "") continue;
      const text = formatCellText(val, 80);
      freq.set(text, (freq.get(text) ?? 0) + 1);
    }

    const topValues = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({
        value,
        count,
        percentage:
          nonNullCount > 0
            ? Number(((count / nonNullCount) * 100).toFixed(1))
            : 0,
      }));

    return {
      name: col,
      kind: "text",
      nonNullCount,
      nullCount,
      distinctCount: freq.size,
      topValues,
    };
  });

  const sampleRows = rows.slice(0, 25).map((row) => {
    const compact: Record<string, unknown> = {};
    for (const col of columns) {
      const val = row[col];
      if (typeof val === "string" && val.length > 120) {
        compact[col] = `${val.slice(0, 119)}…`;
      } else {
        compact[col] = val;
      }
    }
    return compact;
  });

  return {
    rowCount,
    totalReturned,
    truncated,
    columns,
    columnStats,
    sampleRows,
  };
}

/**
 * Parse and validate JSON returned by the LLM for Data Insights.
 */
export function parseInsightsJsonResponse(rawText: string): DataInsights {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  if (!cleaned.startsWith("{")) {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first !== -1 && last > first) {
      cleaned = cleaned.slice(first, last + 1);
    }
  }

  const parsed = JSON.parse(cleaned) as {
    summary?: unknown;
    keyFindings?: unknown;
    observations?: unknown;
  };

  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim().length > 0
      ? parsed.summary.trim()
      : "Query results analyzed.";

  const keyFindings: InsightFinding[] = [];
  if (Array.isArray(parsed.keyFindings)) {
    for (const item of parsed.keyFindings) {
      if (!item || typeof item !== "object") continue;
      const obj = item as {
        label?: unknown;
        value?: unknown;
        detail?: unknown;
      };
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      const value =
        typeof obj.value === "string"
          ? obj.value.trim()
          : typeof obj.value === "number"
          ? String(obj.value)
          : "";
      if (!label || !value) continue;
      const detail =
        typeof obj.detail === "string" && obj.detail.trim().length > 0
          ? obj.detail.trim()
          : undefined;
      keyFindings.push({ label, value, detail });
      if (keyFindings.length >= 6) break;
    }
  }

  const observations: string[] = [];
  if (Array.isArray(parsed.observations)) {
    for (const item of parsed.observations) {
      if (typeof item === "string" && item.trim().length > 0) {
        observations.push(item.trim());
      }
      if (observations.length >= 4) break;
    }
  }

  return {
    summary,
    keyFindings,
    observations,
    generatedAt: Date.now(),
  };
}

/**
 * Deterministic key identifying a specific statement execution result.
 */
export function buildResultInsightsKey(
  messageId: string,
  stmtIndex: number,
  result: StatementExecutionResult
): string {
  const rowCount = result.rows?.length ?? 0;
  const cols = (result.columns ?? []).join(",");
  return `${messageId}:${stmtIndex}:${result.sql}:${rowCount}:${result.totalReturned ?? rowCount}:${cols}`;
}
