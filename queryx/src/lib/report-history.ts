import type {
  ChartConfig,
  ChartType,
  Conversation,
  StatementExecutionResult,
} from "@/types";

export const STORAGE_REPORT_HISTORY = "queryx_report_history_v1";
const MAX_REPORT_HISTORY = 100;

export interface SavedReportEntry {
  id: string;
  reportName: string;
  title: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  statementIndex: number;
  userQuestion?: string;
  sql: string;
  databaseName?: string | null;
  generatedAt: number;
  exportCount: number;
  hasChart: boolean;
  chartType?: ChartType;
  hasInsights: boolean;
  querySuccess: boolean;
}

export type ReportCatalogStatus = "exported" | "ready" | "unavailable";

export interface ReportCatalogItem {
  id: string;
  reportName: string;
  title: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  statementIndex: number;
  userQuestion?: string;
  sql: string;
  databaseName?: string | null;
  timestamp: number | null;
  exportCount: number;
  status: ReportCatalogStatus;
  hasChart: boolean;
  chartType?: ChartType;
  hasInsights: boolean;
  querySuccess: boolean;
  rowCount?: number;
  sourceResult?: StatementExecutionResult;
  sourceChart?: ChartConfig;
  sourceSummary?: string;
}

export function buildReportEntryId(
  conversationId: string,
  messageId: string,
  statementIndex: number
): string {
  return `${conversationId}:${messageId}:${statementIndex}`;
}

export function readReportHistory(): SavedReportEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_REPORT_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedReportEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Record safe report export metadata (never stores credentials or binary PDFs).
 */
export function recordReportExport(
  entry: Omit<SavedReportEntry, "exportCount">
): SavedReportEntry[] {
  const existing = readReportHistory();
  const prev = existing.find((e) => e.id === entry.id);
  const nextItem: SavedReportEntry = {
    ...entry,
    exportCount: (prev?.exportCount ?? 0) + 1,
  };
  const updated = [
    nextItem,
    ...existing.filter((e) => e.id !== entry.id),
  ].slice(0, MAX_REPORT_HISTORY);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        STORAGE_REPORT_HISTORY,
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event("queryx_report_history_change"));
    } catch {
      // ignore quota/privacy errors
    }
  }
  return updated;
}

export function removeReportHistoryEntry(id: string): SavedReportEntry[] {
  const existing = readReportHistory();
  const updated = existing.filter((e) => e.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        STORAGE_REPORT_HISTORY,
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event("queryx_report_history_change"));
    } catch {
      // ignore
    }
  }
  return updated;
}

function deriveReportTitle(params: {
  summary?: string;
  userQuestion?: string;
  conversationTitle?: string;
}): string {
  const candidate =
    params.summary?.trim() ||
    params.userQuestion?.trim() ||
    params.conversationTitle?.trim() ||
    "SQL Query Report";
  return candidate.length > 72 ? `${candidate.slice(0, 71)}…` : candidate;
}

/**
 * Merge persisted report export metadata with live persisted conversations.
 * - Exported entries whose source result still exists -> status "exported" (can regenerate).
 * - Exported entries whose source result was deleted -> status "unavailable" (clearly flagged).
 * - Persisted query results not yet exported -> status "ready" (available to generate/download).
 */
export function buildReportCatalog(
  history: SavedReportEntry[],
  conversations: Conversation[]
): ReportCatalogItem[] {
  const resultMap = new Map<
    string,
    {
      conv: Conversation;
      messageId: string;
      statementIndex: number;
      userQuestion?: string;
      sql: string;
      summary?: string;
      chart?: ChartConfig;
      result: StatementExecutionResult;
      timestamp: number | null;
    }
  >();

  for (const conv of conversations) {
    const messages = Array.isArray(conv.messages) ? conv.messages : [];
    for (let mIdx = 0; mIdx < messages.length; mIdx++) {
      const msg = messages[mIdx];
      if (msg.role !== "assistant" || !Array.isArray(msg.results)) continue;

      const precedingUserQuestion = [...messages.slice(0, mIdx)]
        .reverse()
        .find((m) => m.role === "user")?.content;

      for (let sIdx = 0; sIdx < msg.results.length; sIdx++) {
        const res = msg.results[sIdx];
        if (!res) continue;

        const id = buildReportEntryId(conv.id, msg.id, sIdx);
        const stmt = msg.statements?.[sIdx];
        const timestamp =
          typeof msg.createdAt === "number" && msg.createdAt > 0
            ? msg.createdAt
            : typeof conv.updatedAt === "number" && conv.updatedAt > 0
            ? conv.updatedAt
            : null;

        resultMap.set(id, {
          conv,
          messageId: msg.id,
          statementIndex: sIdx,
          userQuestion: precedingUserQuestion,
          sql: stmt?.sql || res.sql,
          summary: stmt?.summary || res.summary,
          chart: msg.chart,
          result: res,
          timestamp,
        });
      }
    }
  }

  const catalog: ReportCatalogItem[] = [];
  const seenIds = new Set<string>();

  for (const hist of history) {
    seenIds.add(hist.id);
    const live = resultMap.get(hist.id);
    if (live) {
      catalog.push({
        id: hist.id,
        reportName: hist.reportName,
        title: hist.title,
        conversationId: live.conv.id,
        conversationTitle: live.conv.title || "Untitled chat",
        messageId: live.messageId,
        statementIndex: live.statementIndex,
        userQuestion: live.userQuestion ?? hist.userQuestion,
        sql: live.sql,
        databaseName: hist.databaseName,
        timestamp: hist.generatedAt,
        exportCount: hist.exportCount,
        status: "exported",
        hasChart: Boolean(
          live.chart &&
            live.result.success &&
            Array.isArray(live.result.rows) &&
            live.result.rows.length > 0
        ),
        chartType: live.chart?.type,
        hasInsights: Boolean(live.result.insights),
        querySuccess: live.result.success,
        rowCount: Array.isArray(live.result.rows)
          ? live.result.rows.length
          : undefined,
        sourceResult: live.result,
        sourceChart: live.chart,
        sourceSummary: live.summary,
      });
    } else {
      catalog.push({
        id: hist.id,
        reportName: hist.reportName,
        title: hist.title,
        conversationId: hist.conversationId,
        conversationTitle: hist.conversationTitle,
        messageId: hist.messageId,
        statementIndex: hist.statementIndex,
        userQuestion: hist.userQuestion,
        sql: hist.sql,
        databaseName: hist.databaseName,
        timestamp: hist.generatedAt,
        exportCount: hist.exportCount,
        status: "unavailable",
        hasChart: hist.hasChart,
        chartType: hist.chartType,
        hasInsights: hist.hasInsights,
        querySuccess: hist.querySuccess,
      });
    }
  }

  for (const [id, live] of resultMap.entries()) {
    if (seenIds.has(id)) continue;
    const title = deriveReportTitle({
      summary: live.summary,
      userQuestion: live.userQuestion,
      conversationTitle: live.conv.title,
    });
    const hasChart = Boolean(
      live.chart &&
        live.result.success &&
        Array.isArray(live.result.rows) &&
        live.result.rows.length > 0
    );
    catalog.push({
      id,
      reportName: "Not yet exported",
      title,
      conversationId: live.conv.id,
      conversationTitle: live.conv.title || "Untitled chat",
      messageId: live.messageId,
      statementIndex: live.statementIndex,
      userQuestion: live.userQuestion,
      sql: live.sql,
      timestamp: live.timestamp,
      exportCount: 0,
      status: "ready",
      hasChart,
      chartType: live.chart?.type,
      hasInsights: Boolean(live.result.insights),
      querySuccess: live.result.success,
      rowCount: Array.isArray(live.result.rows)
        ? live.result.rows.length
        : undefined,
      sourceResult: live.result,
      sourceChart: live.chart,
      sourceSummary: live.summary,
    });
  }

  catalog.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  return catalog;
}
