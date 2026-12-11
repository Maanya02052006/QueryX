"use client";

import {
  AlertCircle,
  Lightbulb,
  Loader2,
  RotateCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { StatementExecutionResult } from "@/types";

interface DataInsightsCardProps {
  result: StatementExecutionResult;
  isLoading: boolean;
  onRetry?: () => void;
}

export function DataInsightsCard({
  result,
  isLoading,
  onRetry,
}: DataInsightsCardProps) {
  if (!result.success || !Array.isArray(result.rows)) {
    return null;
  }

  const insights = result.insights;
  const error = result.insightsError;

  if (!isLoading && !insights && !error) {
    return null;
  }

  const rowCount = result.rows.length;

  return (
    <section
      aria-label="AI-Powered Data Insights"
      className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
          <h3 className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
            AI-Powered Data Insights
          </h3>
          {result.truncated && (
            <span className="rounded bg-[#FEF3C7] dark:bg-[#78350F]/40 px-1.5 py-0.5 text-[11px] font-medium text-[#92400E] dark:text-[#FBBF24] shrink-0">
              Based on {rowCount} preview rows
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] shrink-0">
          <span className="rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-1.5 py-0.5 font-medium text-[#5A5A62] dark:text-[#D4D4D8] tabular-nums">
            {rowCount} {rowCount === 1 ? "row" : "rows"} analyzed
          </span>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
            <span>Analyzing query results for patterns and key metrics…</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="h-14 rounded-lg bg-[#F8F8F7] dark:bg-[#18181C] border border-[#EFEFED] dark:border-[#27272E] animate-pulse" />
            <div className="h-14 rounded-lg bg-[#F8F8F7] dark:bg-[#18181C] border border-[#EFEFED] dark:border-[#27272E] animate-pulse" />
            <div className="h-14 rounded-lg bg-[#F8F8F7] dark:bg-[#18181C] border border-[#EFEFED] dark:border-[#27272E] animate-pulse" />
          </div>
        </div>
      )}

      {/* Friendly Error State */}
      {!isLoading && error && (
        <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 bg-[#FFFDFD] dark:bg-[#141417]">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5" />
            <div className="text-xs text-[#5A5A62] dark:text-[#A1A1AA] min-w-0">
              <div className="font-medium text-[#111113] dark:text-[#F4F4F6]">
                Couldn&apos;t generate insights for this result
              </div>
              <p className="mt-0.5 text-[#6B6B73] dark:text-[#9A9AA6] break-words">
                {error}
              </p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-2.5 py-1.5 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] transition-colors shrink-0"
            >
              <RotateCw className="w-3 h-3" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Dashboard-style Insights Content */}
      {!isLoading && !error && insights && (
        <div className="p-3.5 space-y-3.5">
          {/* Summary */}
          <div className="rounded-lg border border-[#EFEFED] dark:border-[#27272E] bg-[#FAFAFA] dark:bg-[#18181C] px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
              Summary
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#111113] dark:text-[#F4F4F6]">
              {insights.summary}
            </p>
          </div>

          {/* Key Findings */}
          {insights.keyFindings.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
                <TrendingUp className="w-3 h-3 text-[#1D4ED8] dark:text-[#3B82F6]" />
                <span>Key Findings</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {insights.keyFindings.map((finding, idx) => (
                  <div
                    key={`${finding.label}-${idx}`}
                    className="rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] px-3 py-2.5 min-w-0"
                  >
                    <div className="text-[11px] font-medium text-[#6B6B73] dark:text-[#9A9AA6] truncate">
                      {finding.label}
                    </div>
                    <div
                      className="mt-0.5 text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F6] tabular-nums truncate"
                      title={finding.value}
                    >
                      {finding.value}
                    </div>
                    {finding.detail && (
                      <div
                        className="mt-0.5 text-[11px] text-[#5A5A62] dark:text-[#A1A1AA] truncate"
                        title={finding.detail}
                      >
                        {finding.detail}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Important Observations */}
          {insights.observations.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
                <Lightbulb className="w-3 h-3 text-[#D97706] dark:text-[#FBBF24]" />
                <span>Important Observations</span>
              </div>
              <ul className="space-y-1.5">
                {insights.observations.map((obs, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-[13px] leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] mt-2 shrink-0" />
                    <span>{obs}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
