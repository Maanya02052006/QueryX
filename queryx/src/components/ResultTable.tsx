"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { StatementExecutionResult } from "@/types";

interface ResultTableProps {
  result: StatementExecutionResult;
}

const PAGE_SIZE = 25;

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function ResultTable({ result }: ResultTableProps) {
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);

  const columns = useMemo(() => result.columns ?? [], [result.columns]);
  const rows = useMemo(() => result.rows ?? [], [result.rows]);

  const filteredRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      columns.some((col) =>
        formatCellValue(row[col]).toLowerCase().includes(q)
      )
    );
  }, [rows, columns, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filteredRows.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE
  );

  if (!result.success) {
    return (
      <div className="rounded-xl border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-3.5 py-2.5 text-sm text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626] dark:text-[#F87171]" />
        <div className="min-w-0">
          <div className="font-medium">MySQL Error</div>
          <p className="mt-0.5 text-[13px] leading-relaxed font-mono break-words text-[#7F1D1D] dark:text-[#FECACA]">
            {result.error || "Query failed."}
          </p>
        </div>
      </div>
    );
  }

  // Non-tabular statement (CREATE DB, CREATE TABLE, INSERT, UPDATE, DELETE, USE)
  if (!result.rows) {
    return (
      <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#FAFAFA] dark:bg-[#141417] px-3.5 py-2.5 text-[13px] text-[#3F3F46] dark:text-[#D4D4D8] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#34D399] shrink-0" />
          <span className="font-medium text-[#111113] dark:text-[#F4F4F6]">
            {result.switchedDatabase
              ? `Switched active database to \`${result.switchedDatabase}\``
              : result.kind === "ddl_database"
              ? "Database operation completed"
              : result.kind === "ddl_table"
              ? "Table schema updated"
              : typeof result.affectedRows === "number"
              ? `${result.affectedRows} ${
                  result.affectedRows === 1 ? "row" : "rows"
                } affected`
              : "Query executed"}
          </span>
          {result.insertId ? (
            <span className="text-xs text-[#6B6B73] dark:text-[#9A9AA6] font-mono tabular-nums">
              · Last ID: {String(result.insertId)}
            </span>
          ) : null}
          {result.info ? (
            <span className="text-xs text-[#6B6B73] dark:text-[#9A9AA6]">
              · {result.info}
            </span>
          ) : null}
        </div>
        <span className="text-xs text-[#8E8E95] dark:text-[#71717A] font-mono tabular-nums">
          {result.durationMs} ms
        </span>
      </div>
    );
  }

  const downloadCsv = () => {
    const header = columns.map(escapeCsvCell).join(",");
    const body = filteredRows
      .map((row) => columns.map((col) => escapeCsvCell(row[col])).join(","))
      .join("\n");
    const blob = new Blob([`${header}\n${body}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `queryx-result-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(filteredRows, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `queryx-result-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
        <div className="flex items-center gap-2 text-xs text-[#5A5A62] dark:text-[#A1A1AA] tabular-nums">
          <span className="font-medium text-[#111113] dark:text-[#F4F4F6]">
            {filteredRows.length} {filteredRows.length === 1 ? "row" : "rows"}
          </span>
          {result.truncated && (
            <span className="rounded bg-[#FEF3C7] dark:bg-[#78350F]/40 px-1.5 py-0.5 text-[11px] font-medium text-[#92400E] dark:text-[#FBBF24]">
              Preview capped at {rows.length} of {result.totalReturned}
            </span>
          )}
          <span className="text-[#8E8E95] dark:text-[#71717A] font-mono">
            · {result.durationMs} ms
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {rows.length > 8 && (
            <div className="relative">
              <Search className="w-3 h-3 text-[#8E8E95] dark:text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
                placeholder="Filter rows..."
                className="h-7 w-36 rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] pl-6 pr-2 text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#8E8E95] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
              />
            </div>
          )}

          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={downloadCsv}
                className="inline-flex items-center gap-1 h-7 rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-2 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] transition-colors"
                title="Download CSV"
              >
                <Download className="w-3 h-3" />
                CSV
              </button>
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-1 h-7 rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-2 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] transition-colors"
                title="Download JSON"
              >
                JSON
              </button>
            </>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-[#6B6B73] dark:text-[#9A9AA6]">
          Query returned 0 rows.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F8F8F7] dark:bg-[#18181C] border-b border-[#E5E5E3] dark:border-[#27272E]">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col}
                    className="px-3.5 py-2 font-mono text-[11px] font-semibold tracking-wide text-[#5A5A62] dark:text-[#A1A1AA] whitespace-nowrap border-r border-[#EFEFED] dark:border-[#27272E] last:border-r-0"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFED] dark:divide-[#27272E]">
              {pageRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-[#FAFAFA] dark:hover:bg-[#1A1A1F] transition-colors"
                >
                  {columns.map((col) => {
                    const val = row[col];
                    const isNull = val === null || val === undefined;
                    const isNum = typeof val === "number";
                    return (
                      <td
                        key={col}
                        className={`px-3.5 py-2 whitespace-nowrap max-w-[320px] truncate border-r border-[#F3F3F1] dark:border-[#222228] last:border-r-0 ${
                          isNull
                            ? "font-mono text-xs italic text-[#9CA3AF] dark:text-[#71717A]"
                            : isNum
                            ? "font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6]"
                            : "text-[#111113] dark:text-[#E4E4E7]"
                        }`}
                        title={isNull ? "NULL" : formatCellValue(val)}
                      >
                        {isNull ? "NULL" : formatCellValue(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-3.5 py-2 border-t border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-xs text-[#5A5A62] dark:text-[#A1A1AA] tabular-nums">
          <span>
            Page {safePage + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
