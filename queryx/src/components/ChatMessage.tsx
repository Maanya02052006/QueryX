"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  CornerDownRight,
  FileDown,
  Loader2,
  Play,
  X,
} from "lucide-react";
import type { ChatMessage as ChatMessageType } from "@/types";
import { SqlCodeBlock } from "@/components/SqlCodeBlock";
import { ResultChart } from "@/components/ResultChart";
import { ResultTable } from "@/components/ResultTable";
import { DataInsightsCard } from "@/components/DataInsightsCard";
import { downloadQueryReportPdf } from "@/lib/pdf-report";
import {
  buildReportEntryId,
  recordReportExport,
} from "@/lib/report-history";

interface ChatMessageProps {
  message: ChatMessageType;
  conversationId?: string;
  conversationTitle?: string;
  userQuestion?: string;
  databaseName?: string | null;
  isExecuting: boolean;
  loadingInsightsKeys?: Record<string, boolean>;
  onConfirmExecute: (messageId: string) => void;
  onCancelPending: (messageId: string) => void;
  onRunEditedSql: (messageId: string, stmtIndex: number, newSql: string) => void;
  onRetryInsights?: (messageId: string, stmtIndex: number) => void;
}

export function ChatMessage({
  message,
  conversationId,
  conversationTitle,
  userQuestion,
  databaseName,
  isExecuting,
  loadingInsightsKeys,
  onConfirmExecute,
  onCancelPending,
  onRunEditedSql,
  onRetryInsights,
}: ChatMessageProps) {
  const messageRef = useRef<HTMLDivElement>(null);
  const [downloadingPdfIdx, setDownloadingPdfIdx] = useState<number | null>(
    null
  );
  const [pdfErrors, setPdfErrors] = useState<Record<number, string>>({});
  if (message.role === "user") {
    return (
      <div className="flex flex-col items-end gap-1">
        {message.isFollowUp && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#6B6B73] dark:text-[#9A9AA6] px-1.5">
            <CornerDownRight className="w-2.5 h-2.5" />
            Follow-up question
          </span>
        )}
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl bg-[#F3F3F1] dark:bg-[#18181C] border border-[#E8E8E5] dark:border-[#27272E] px-4 py-2.5 text-[14px] leading-relaxed text-[#111113] dark:text-[#F4F4F6] whitespace-pre-wrap">
          {message.content}
        </div>
      </div>
    );
  }

  const statements = message.statements ?? [];
  const results = message.results ?? [];
  const isPending = message.status === "pending_confirmation";
  const destructiveReasons = statements
    .filter((s) => s.destructiveReason)
    .map((s) => s.destructiveReason as string);

  const handleDownloadPdf = async (stmtIdx: number) => {
    const stmt = statements[stmtIdx];
    const result = results[stmtIdx];
    if (!stmt || !result || downloadingPdfIdx !== null) return;

    setDownloadingPdfIdx(stmtIdx);
    setPdfErrors((prev) => {
      const next = { ...prev };
      delete next[stmtIdx];
      return next;
    });

    try {
      const chartId = `${message.id}:${stmtIdx}`;
      const chartEl = messageRef.current?.querySelector<HTMLElement>(
        `[data-queryx-chart="${CSS.escape(chartId)}"]`
      );
      const generatedAt = new Date();
      const filename = await downloadQueryReportPdf({
        userQuestion,
        sql: stmt.sql,
        statementSummary: stmt.summary,
        result,
        chart: message.chart,
        chartElement: chartEl,
        databaseName,
        generatedAt,
      });

      if (conversationId) {
        const titleCandidate =
          stmt.summary?.trim() ||
          userQuestion?.trim() ||
          conversationTitle?.trim() ||
          "SQL Query Report";
        recordReportExport({
          id: buildReportEntryId(conversationId, message.id, stmtIdx),
          reportName: filename,
          title:
            titleCandidate.length > 72
              ? `${titleCandidate.slice(0, 71)}…`
              : titleCandidate,
          conversationId,
          conversationTitle: conversationTitle || "Untitled chat",
          messageId: message.id,
          statementIndex: stmtIdx,
          userQuestion,
          sql: stmt.sql,
          databaseName: databaseName ?? null,
          generatedAt: generatedAt.getTime(),
          hasChart: Boolean(
            message.chart &&
              result.success &&
              Array.isArray(result.rows) &&
              result.rows.length > 0
          ),
          chartType: message.chart?.type,
          hasInsights: Boolean(result.insights),
          querySuccess: result.success,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to generate PDF report.";
      setPdfErrors((prev) => ({ ...prev, [stmtIdx]: msg }));
    } finally {
      setDownloadingPdfIdx(null);
    }
  };

  return (
    <div ref={messageRef} className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-lg bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] flex items-center justify-center font-mono text-[10px] font-bold shrink-0 mt-0.5">
        QX
      </div>

      <div className="flex-1 min-w-0 space-y-3">
        {message.error ? (
          <div className="rounded-xl border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-4 py-3 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed">
            {message.error}
          </div>
        ) : (
          <p className="text-[14px] leading-[1.65] text-[#111113] dark:text-[#F4F4F6] whitespace-pre-wrap">
            {message.content}
          </p>
        )}

        {statements.length > 0 && (
          <div className="space-y-3">
            {statements.map((stmt, idx) => {
              const result = results[idx];
              return (
                <div key={idx} className="space-y-2">
                  <SqlCodeBlock
                    sql={stmt.sql}
                    summary={stmt.summary}
                    disabled={isExecuting}
                    onRunEdited={(newSql) =>
                      onRunEditedSql(message.id, idx, newSql)
                    }
                  />
                  {result && message.chart && (
                    <ResultChart
                      result={result}
                      chart={message.chart}
                      summary={stmt.summary}
                      chartId={`${message.id}:${idx}`}
                    />
                  )}
                  {result && <ResultTable result={result} />}
                  {result && result.success && Array.isArray(result.rows) && (
                    <DataInsightsCard
                      result={result}
                      isLoading={Boolean(
                        loadingInsightsKeys?.[`${message.id}:${idx}`]
                      )}
                      onRetry={
                        onRetryInsights
                          ? () => onRetryInsights(message.id, idx)
                          : undefined
                      }
                    />
                  )}
                  {result && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {pdfErrors[idx] ? (
                        <span className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                          {pdfErrors[idx]}
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        disabled={downloadingPdfIdx === idx}
                        onClick={() => void handleDownloadPdf(idx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] hover:border-[#D4D4D0] dark:hover:border-[#363640] px-3 py-1.5 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors disabled:opacity-50"
                        title="Download formatted PDF report for this query result"
                      >
                        {downloadingPdfIdx === idx ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8] dark:text-[#3B82F6]" />
                        ) : (
                          <FileDown className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6]" />
                        )}
                        <span>
                          {downloadingPdfIdx === idx
                            ? "Generating PDF…"
                            : "Download PDF Report"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {isPending && (
          <div className="rounded-xl border border-[#FCD34D] dark:border-[#92400E] bg-[#FFFBEB] dark:bg-[#451A03]/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5" />
              <div className="text-xs text-[#78350F] dark:text-[#FDE68A]">
                <div className="font-semibold">Confirmation required</div>
                <p className="mt-0.5 text-[#92400E] dark:text-[#FCD34D]">
                  {destructiveReasons[0] ||
                    "Review the SQL above before executing it on your database."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => onCancelPending(message.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3 py-1.5 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => onConfirmExecute(message.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB] disabled:opacity-50"
              >
                {isExecuting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3 h-3 fill-current" />
                )}
                Run SQL
              </button>
            </div>
          </div>
        )}

        {message.status === "cancelled" && (
          <div className="text-xs text-[#8E8E95] dark:text-[#71717A] italic">
            Execution cancelled. You can still edit and run the SQL above.
          </div>
        )}
      </div>
    </div>
  );
}
