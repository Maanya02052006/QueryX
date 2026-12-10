"use client";

import { AlertTriangle, Loader2, Play, X } from "lucide-react";
import type { ChatMessage as ChatMessageType } from "@/types";
import { SqlCodeBlock } from "@/components/SqlCodeBlock";
import { ResultChart } from "@/components/ResultChart";
import { ResultTable } from "@/components/ResultTable";

interface ChatMessageProps {
  message: ChatMessageType;
  isExecuting: boolean;
  onConfirmExecute: (messageId: string) => void;
  onCancelPending: (messageId: string) => void;
  onRunEditedSql: (messageId: string, stmtIndex: number, newSql: string) => void;
}

export function ChatMessage({
  message,
  isExecuting,
  onConfirmExecute,
  onCancelPending,
  onRunEditedSql,
}: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl bg-[#F3F3F1] border border-[#E8E8E5] px-4 py-2.5 text-[14px] leading-relaxed text-[#111113] whitespace-pre-wrap">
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

  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-lg bg-[#111113] text-white flex items-center justify-center font-mono text-[10px] font-bold shrink-0 mt-0.5">
        QX
      </div>

      <div className="flex-1 min-w-0 space-y-3">
        {message.error ? (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B] leading-relaxed">
            {message.error}
          </div>
        ) : (
          <p className="text-[14px] leading-[1.65] text-[#111113] whitespace-pre-wrap">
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
                    />
                  )}
                  {result && <ResultTable result={result} />}
                </div>
              );
            })}
          </div>
        )}

        {isPending && (
          <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div className="text-xs text-[#78350F]">
                <div className="font-semibold">Confirmation required</div>
                <p className="mt-0.5 text-[#92400E]">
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
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] bg-white px-3 py-1.5 text-xs font-medium text-[#5A5A62] hover:bg-[#F8F8F7] disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => onConfirmExecute(message.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111113] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-50"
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
          <div className="text-xs text-[#8E8E95] italic">
            Execution cancelled. You can still edit and run the SQL above.
          </div>
        )}
      </div>
    </div>
  );
}
