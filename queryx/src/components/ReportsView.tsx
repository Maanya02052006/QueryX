"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Database,
  ExternalLink,
  FileDown,
  FileText,
  Info,
  Loader2,
  PieChart,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ChartConfig, Conversation, StatementExecutionResult } from "@/types";
import { STORAGE_CONVERSATIONS } from "@/lib/dashboard-utils";
import {
  buildReportCatalog,
  removeReportHistoryEntry,
  recordReportExport,
  STORAGE_REPORT_HISTORY,
  type ReportCatalogItem,
  type ReportCatalogStatus,
  type SavedReportEntry,
} from "@/lib/report-history";
import {
  captureChartElementAsPng,
  downloadQueryReportPdf,
} from "@/lib/pdf-report";
import { ResultChart } from "@/components/ResultChart";

type StatusFilter = "all" | ReportCatalogStatus;
type ContentFilter = "all" | "chart" | "insights";

const storageListeners = new Set<() => void>();

function subscribeStorage(listener: () => void) {
  storageListeners.add(listener);
  const onChange = () => listener();
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onChange);
    window.addEventListener("queryx_report_history_change", onChange);
  }
  return () => {
    storageListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("queryx_report_history_change", onChange);
    }
  };
}

function readLocalStorageItem(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const emptySubscribe = () => () => {};

function formatTimestamp(ts: number | null): string {
  if (!ts || ts <= 0) return "Date unavailable";
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "Date unavailable";
  }
}

function waitForChartPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 140);
      });
    });
  });
}

export function ReportsView() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const rawHistory = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_REPORT_HISTORY),
    () => null
  );
  const rawConvs = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_CONVERSATIONS),
    () => null
  );

  const history = useMemo<SavedReportEntry[]>(() => {
    if (!rawHistory) return [];
    try {
      const parsed = JSON.parse(rawHistory) as SavedReportEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [rawHistory]);

  const conversations = useMemo<Conversation[]>(() => {
    if (!rawConvs) return [];
    try {
      const parsed = JSON.parse(rawConvs) as Conversation[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [rawConvs]);

  const catalog = useMemo(
    () => buildReportCatalog(history, conversations),
    [history, conversations]
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [contentFilter, setContentFilter] = useState<ContentFilter>("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});

  const [captureTarget, setCaptureTarget] = useState<{
    id: string;
    result: StatementExecutionResult;
    chart: ChartConfig;
    summary?: string;
  } | null>(null);
  const captureContainerRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    let exported = 0;
    let ready = 0;
    let unavailable = 0;
    for (const item of catalog) {
      if (item.status === "exported") exported++;
      else if (item.status === "ready") ready++;
      else unavailable++;
    }
    return { all: catalog.length, exported, ready, unavailable };
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (contentFilter === "chart" && !item.hasChart) return false;
      if (contentFilter === "insights" && !item.hasInsights) return false;
      if (!q) return true;
      return (
        item.reportName.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.userQuestion?.toLowerCase().includes(q) ?? false) ||
        item.sql.toLowerCase().includes(q) ||
        item.conversationTitle.toLowerCase().includes(q) ||
        (item.databaseName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [catalog, search, statusFilter, contentFilter]);

  const handleDownloadReport = async (item: ReportCatalogItem) => {
    if (!item.sourceResult || downloadingId !== null) return;

    setDownloadingId(item.id);
    setActionErrors((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    try {
      let chartImageOverride = undefined;
      if (item.hasChart && item.sourceChart) {
        setCaptureTarget({
          id: item.id,
          result: item.sourceResult,
          chart: item.sourceChart,
          summary: item.sourceSummary,
        });
        await waitForChartPaint();
        chartImageOverride = await captureChartElementAsPng(
          captureContainerRef.current
        );
        setCaptureTarget(null);
      }

      const generatedAt = new Date();
      const filename = await downloadQueryReportPdf({
        userQuestion: item.userQuestion,
        sql: item.sql,
        statementSummary: item.sourceSummary,
        result: item.sourceResult,
        chart: item.sourceChart,
        chartImageOverride,
        databaseName: item.databaseName ?? null,
        generatedAt,
      });

      recordReportExport({
        id: item.id,
        reportName: filename,
        title: item.title,
        conversationId: item.conversationId,
        conversationTitle: item.conversationTitle,
        messageId: item.messageId,
        statementIndex: item.statementIndex,
        userQuestion: item.userQuestion,
        sql: item.sql,
        databaseName: item.databaseName ?? null,
        generatedAt: generatedAt.getTime(),
        hasChart: item.hasChart,
        chartType: item.chartType,
        hasInsights: item.hasInsights,
        querySuccess: item.querySuccess,
      });
    } catch (err) {
      setCaptureTarget(null);
      const msg =
        err instanceof Error ? err.message : "Failed to generate PDF report.";
      setActionErrors((prev) => ({ ...prev, [item.id]: msg }));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
            Reports
          </h2>
          <p className="mt-1 text-sm text-[#5A5A62] dark:text-[#A1A1AA]">
            Review exported PDF report metadata and regenerate reports from
            persisted workspace query results.
          </p>
        </div>

        <Link
          href="/workspace"
          className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] px-3.5 py-2 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors"
        >
          <span>Open Query Workspace</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6]" />
        </Link>
      </div>

      {/* Honest Storage Explanation Banner */}
      <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] px-4 py-3 flex items-start gap-2.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
        <Info className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          PDF files are generated locally in your browser and saved to your
          device&apos;s Downloads folder. QueryX stores safe report metadata and
          regenerates PDFs dynamically whenever the underlying conversation
          result is still available.
        </p>
      </div>

      {/* Search & Filter Controls */}
      {hydrated && catalog.length > 0 && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "exported", label: `Exported (${counts.exported})` },
                { id: "ready", label: `Ready to export (${counts.ready})` },
                {
                  id: "unavailable",
                  label: `Unavailable (${counts.unavailable})`,
                },
              ] as Array<{ id: StatusFilter; label: string }>
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    active
                      ? "bg-[#1D4ED8] dark:bg-[#3B82F6] border-[#1D4ED8] dark:border-[#3B82F6] text-white"
                      : "bg-white dark:bg-[#141417] border-[#E5E5E3] dark:border-[#27272E] text-[#5A5A62] dark:text-[#A1A1AA] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search & Content Type Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-[#8E8E95] dark:text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search report name, question, SQL…"
                className="h-8 w-full sm:w-64 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] pl-8 pr-3 text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
              />
            </div>

            <select
              value={contentFilter}
              onChange={(e) =>
                setContentFilter(e.target.value as ContentFilter)
              }
              aria-label="Filter by report contents"
              className="h-8 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-2.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] dark:[color-scheme:dark]"
            >
              <option value="all">All contents</option>
              <option value="chart">With chart</option>
              <option value="insights">With AI insights</option>
            </select>
          </div>
        </div>
      )}

      {/* Report List / Empty States */}
      {!hydrated ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl bg-[#F8F8F7] dark:bg-[#141417] border border-[#E5E5E3] dark:border-[#27272E] animate-pulse" />
          <div className="h-24 rounded-xl bg-[#F8F8F7] dark:bg-[#141417] border border-[#E5E5E3] dark:border-[#27272E] animate-pulse" />
        </div>
      ) : catalog.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-8 sm:p-12 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex items-center justify-center mx-auto">
            <FileText className="w-5 h-5 text-[#6B6B73] dark:text-[#9A9AA6]" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-[#111113] dark:text-[#F4F4F6]">
              No reports available yet
            </h3>
            <p className="text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
              Run a query in Query Workspace and click{" "}
              <strong>Download PDF Report</strong> on any result. Exported
              reports and query results available for PDF generation will appear
              here.
            </p>
          </div>
          <div>
            <Link
              href="/workspace?new=1"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors"
            >
              <span>Open Query Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      ) : filteredCatalog.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-8 text-center space-y-3">
          <div className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
            No matching reports found
          </div>
          <p className="text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
            Try adjusting your search query or status filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
              setContentFilter("all");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] px-3 py-1.5 text-xs font-medium text-[#111113] dark:text-[#F4F4F6]"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCatalog.map((item) => {
            const isDownloading = downloadingId === item.id;
            const err = actionErrors[item.id];
            const isAvailable =
              item.status !== "unavailable" && Boolean(item.sourceResult);

            return (
              <article
                key={item.id}
                className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === "exported" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] dark:bg-[#064E3B]/50 px-2 py-0.5 text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
                          <CheckCircle2 className="w-3 h-3" />
                          Exported
                          {item.exportCount > 1
                            ? ` (${item.exportCount}×)`
                            : ""}
                        </span>
                      ) : item.status === "ready" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#EFF6FF] dark:bg-[#1D4ED8]/20 px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                          <FileText className="w-3 h-3" />
                          Ready to export
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] dark:bg-[#78350F]/40 px-2 py-0.5 text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]">
                          <AlertCircle className="w-3 h-3" />
                          Result unavailable
                        </span>
                      )}

                      <span className="font-mono text-xs text-[#5A5A62] dark:text-[#A1A1AA] truncate">
                        {item.reportName}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] break-words">
                      {item.title}
                    </h3>

                    {item.userQuestion && item.userQuestion !== item.title && (
                      <p className="text-xs text-[#5A5A62] dark:text-[#A1A1AA] break-words">
                        Question: “{item.userQuestion}”
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isAvailable ? (
                      <>
                        <Link
                          href={`/workspace?chat=${encodeURIComponent(
                            item.conversationId
                          )}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] px-2.5 py-1.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Conversation</span>
                        </Link>

                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => void handleDownloadReport(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-50"
                        >
                          {isDownloading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : item.status === "exported" ? (
                            <RotateCw className="w-3.5 h-3.5" />
                          ) : (
                            <FileDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isDownloading
                              ? "Generating PDF…"
                              : item.status === "exported"
                              ? "Regenerate PDF"
                              : "Download PDF"}
                          </span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => removeReportHistoryEntry(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] px-2.5 py-1.5 text-xs font-medium text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#DC2626] dark:hover:text-[#F87171] transition-colors"
                        title="Remove entry from report history"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* SQL Snippet */}
                <div className="rounded-lg border border-[#EFEFED] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] px-3 py-2 font-mono text-xs text-[#3F3F46] dark:text-[#D4D4D8] truncate">
                  {item.sql || "(No SQL text)"}
                </div>

                {/* Metadata Footer */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {item.status === "ready"
                      ? `Executed ${formatTimestamp(item.timestamp)}`
                      : `Generated ${formatTimestamp(item.timestamp)}`}
                  </span>

                  <span className="truncate max-w-[200px]">
                    Chat: {item.conversationTitle}
                  </span>

                  {item.databaseName && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Database className="w-3 h-3" />
                      {item.databaseName}
                    </span>
                  )}

                  {typeof item.rowCount === "number" && (
                    <span className="tabular-nums">
                      {item.rowCount} {item.rowCount === 1 ? "row" : "rows"}
                    </span>
                  )}

                  {item.hasChart && (
                    <span className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA]">
                      {item.chartType === "pie" ? (
                        <PieChart className="w-3 h-3" />
                      ) : (
                        <BarChart3 className="w-3 h-3" />
                      )}
                      {item.chartType === "pie" ? "Pie chart" : "Bar chart"}
                    </span>
                  )}

                  {item.hasInsights && (
                    <span className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA]">
                      <Sparkles className="w-3 h-3" />
                      AI Insights
                    </span>
                  )}
                </div>

                {!isAvailable && (
                  <div className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                    The underlying conversation or query result is no longer
                    available in local history, so this PDF cannot be
                    regenerated.
                  </div>
                )}

                {err && (
                  <div className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                    {err}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Off-screen chart renderer for regenerating PDFs that include charts */}
      {captureTarget && (
        <div
          ref={captureContainerRef}
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 w-[680px] opacity-0 pointer-events-none"
        >
          <ResultChart
            result={captureTarget.result}
            chart={captureTarget.chart}
            summary={captureTarget.summary}
            chartId={`report-capture-${captureTarget.id}`}
            disableAnimation
          />
        </div>
      )}
    </div>
  );
}
