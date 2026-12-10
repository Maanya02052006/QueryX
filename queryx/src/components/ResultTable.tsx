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
      <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B] flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
        <div className="min-w-0">
          <div className="font-medium">MySQL Error</div>
          <p className="mt-0.5 text-[13px] leading-relaxed font-mono break-words text-[#7F1D1D]">
            {result.error || "Query failed."}
          </p>
        </div>
      </div>
    );
  }

  // Non-tabular statement (CREATE DB, CREATE TABLE, INSERT, UPDATE, DELETE, USE)
  if (!result.rows) {
    return (
      <div className="rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3.5 py-2.5 text-[13px] text-[#3F3F46] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
          <span className="font-medium text-[#111113]">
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
            <span className="text-xs text-[#6B6B73] font-mono tabular-nums">
              · Last ID: {String(result.insertId)}
            </span>
          ) : null}
          {result.info ? (
            <span className="text-xs text-[#6B6B73]">· {result.info}</span>
          ) : null}
        </div>
        <span className="text-xs text-[#8E8E95] font-mono tabular-nums">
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
    <div className="rounded-xl border border-[#E5E5E3] bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] bg-[#F8F8F7]">
        <div className="flex items-center gap-2 text-xs text-[#5A5A62] tabular-nums">
          <span className="font-medium text-[#111113]">
            {filteredRows.length} {filteredRows.length === 1 ? "row" : "rows"}
          </span>
          {result.truncated && (
            <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-medium text-[#92400E]">
              Preview capped at {rows.length} of {result.totalReturned}
            </span>
          )}
          <span className="text-[#8E8E95] font-mono">· {result.durationMs} ms</span>
        </div>

        <div className="flex items-center gap-1.5">
          {rows.length > 8 && (
            <div className="relative">
              <Search className="w-3 h-3 text-[#8E8E95] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
                placeholder="Filter rows..."
                className="h-7 w-36 rounded-md border border-[#E5E5E3] bg-white pl-6 pr-2 text-xs text-[#111113] placeholder:text-[#8E8E95] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          )}

          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={downloadCsv}
                className="inline-flex items-center gap-1 h-7 rounded-md border border-[#E5E5E3] bg-white px-2 text-xs font-medium text-[#5A5A62] hover:text-[#111113] hover:bg-[#F3F3F1] transition-colors"
                title="Download CSV"
              >
                <Download className="w-3 h-3" />
                CSV
              </button>
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-1 h-7 rounded-md border border-[#E5E5E3] bg-white px-2 text-xs font-medium text-[#5A5A62] hover:text-[#111113] hover:bg-[#F3F3F1] transition-colors"
                title="Download JSON"
              >
                JSON
              </button>
            </>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-[#6B6B73]">
          Query returned 0 rows.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F8F8F7] border-b border-[#E5E5E3]">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col}
                    className="px-3.5 py-2 font-mono text-[11px] font-semibold tracking-wide text-[#5A5A62] whitespace-nowrap border-r border-[#EFEFED] last:border-r-0"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFED]">
              {pageRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-[#FAFAFA] transition-colors"
                >
                  {columns.map((col) => {
                    const val = row[col];
                    const isNull = val === null || val === undefined;
                    const isNum = typeof val === "number";
                    return (
                      <td
                        key={col}
                        className={`px-3.5 py-2 whitespace-nowrap max-w-[320px] truncate border-r border-[#F3F3F1] last:border-r-0 ${
                          isNull
                            ? "font-mono text-xs italic text-[#9CA3AF]"
                            : isNum
                            ? "font-mono tabular-nums text-[#111113]"
                            : "text-[#111113]"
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
        <div className="flex items-center justify-between px-3.5 py-2 border-t border-[#E5E5E3] bg-[#F8F8F7] text-xs text-[#5A5A62] tabular-nums">
          <span>
            Page {safePage + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F3F3F1] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F3F3F1] disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
