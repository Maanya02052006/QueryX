"use client";

import { useState } from "react";
import { Check, Copy, Pencil, Play, X } from "lucide-react";

const SQL_KEYWORDS = new Set([
  "SELECT",
  "FROM",
  "WHERE",
  "INSERT",
  "INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE",
  "CREATE",
  "DATABASE",
  "SCHEMA",
  "TABLE",
  "IF",
  "NOT",
  "EXISTS",
  "DROP",
  "ALTER",
  "ADD",
  "COLUMN",
  "MODIFY",
  "CHANGE",
  "RENAME",
  "TRUNCATE",
  "USE",
  "SHOW",
  "DATABASES",
  "TABLES",
  "DESCRIBE",
  "DESC",
  "ASC",
  "EXPLAIN",
  "JOIN",
  "INNER",
  "LEFT",
  "RIGHT",
  "OUTER",
  "CROSS",
  "ON",
  "AS",
  "AND",
  "OR",
  "IN",
  "IS",
  "NULL",
  "LIKE",
  "BETWEEN",
  "GROUP",
  "BY",
  "HAVING",
  "ORDER",
  "LIMIT",
  "OFFSET",
  "DISTINCT",
  "UNION",
  "ALL",
  "CASE",
  "WHEN",
  "THEN",
  "ELSE",
  "END",
  "PRIMARY",
  "KEY",
  "FOREIGN",
  "REFERENCES",
  "UNIQUE",
  "DEFAULT",
  "AUTO_INCREMENT",
  "CONSTRAINT",
  "INDEX",
  "COUNT",
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COALESCE",
  "CHARACTER",
  "COLLATE",
  "ENGINE",
  "CASCADE",
  "RESTRICT",
  "WITH",
  "OVER",
  "PARTITION",
]);

interface Token {
  type: "keyword" | "string" | "number" | "comment" | "ident" | "plain";
  value: string;
}

function tokenizeSql(sql: string): Token[] {
  const tokens: Token[] = [];
  const regex =
    /(--[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'])*'|"(?:\\.|[^"])*"|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|\s+|[^\s\w'"`-]+)/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(sql)) !== null) {
    const val = match[0];
    if (val.startsWith("--") || val.startsWith("#") || val.startsWith("/*")) {
      tokens.push({ type: "comment", value: val });
    } else if (val.startsWith("'") || val.startsWith('"')) {
      tokens.push({ type: "string", value: val });
    } else if (val.startsWith("`")) {
      tokens.push({ type: "ident", value: val });
    } else if (/^\d/.test(val)) {
      tokens.push({ type: "number", value: val });
    } else if (/^[A-Za-z_]/.test(val) && SQL_KEYWORDS.has(val.toUpperCase())) {
      tokens.push({ type: "keyword", value: val });
    } else {
      tokens.push({ type: "plain", value: val });
    }
  }
  return tokens;
}

interface SqlCodeBlockProps {
  sql: string;
  summary?: string;
  onRunEdited?: (newSql: string) => void;
  disabled?: boolean;
}

export function SqlCodeBlock({
  sql,
  summary,
  onRunEdited,
  disabled,
}: SqlCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(sql);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editing ? draft : sql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRunEdit = () => {
    if (!onRunEdited || !draft.trim()) return;
    setEditing(false);
    onRunEdited(draft.trim());
  };

  const tokens = tokenizeSql(sql);

  return (
    <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F3F3F1] dark:bg-[#18181C]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
            SQL
          </span>
          {summary && (
            <span className="text-xs text-[#5A5A62] dark:text-[#A1A1AA] truncate">
              · {summary}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onRunEdited && !editing && (
            <button
              type="button"
              onClick={() => {
                setDraft(sql);
                setEditing(true);
              }}
              disabled={disabled}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#E8E8E5] dark:hover:bg-[#222228] transition-colors disabled:opacity-40"
              title="Edit and re-run SQL"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#E8E8E5] dark:hover:bg-[#222228] transition-colors"
            title="Copy SQL"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[#059669] dark:text-[#34D399]" />
                <span className="text-[#059669] dark:text-[#34D399]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {editing ? (
        <div className="p-3 bg-white dark:bg-[#111114]">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={Math.min(10, Math.max(3, draft.split("\n").length + 1))}
            className="w-full font-mono text-[13px] leading-relaxed text-[#111113] dark:text-[#F4F4F6] bg-[#FAFAFA] dark:bg-[#18181C] border border-[#D4D4D0] dark:border-[#363640] rounded-lg p-2.5 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] resize-y"
            spellCheck={false}
          />
          <div className="mt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-2.5 py-1.5 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24]"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRunEdit}
              disabled={disabled || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB] disabled:opacity-40"
            >
              <Play className="w-3 h-3 fill-current" />
              Run edited SQL
            </button>
          </div>
        </div>
      ) : (
        <pre className="px-3.5 py-3 overflow-x-auto font-mono text-[13px] leading-[1.6] text-[#111113] dark:text-[#E4E4E7] bg-white dark:bg-[#141417]">
          <code>
            {tokens.map((tok, idx) => {
              switch (tok.type) {
                case "keyword":
                  return (
                    <span
                      key={idx}
                      className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]"
                    >
                      {tok.value}
                    </span>
                  );
                case "string":
                  return (
                    <span
                      key={idx}
                      className="text-[#047857] dark:text-[#34D399]"
                    >
                      {tok.value}
                    </span>
                  );
                case "number":
                  return (
                    <span
                      key={idx}
                      className="text-[#B45309] dark:text-[#FBBF24]"
                    >
                      {tok.value}
                    </span>
                  );
                case "comment":
                  return (
                    <span
                      key={idx}
                      className="text-[#8E8E95] dark:text-[#71717A] italic"
                    >
                      {tok.value}
                    </span>
                  );
                case "ident":
                  return (
                    <span
                      key={idx}
                      className="text-[#111113] dark:text-[#F4F4F6] font-medium"
                    >
                      {tok.value}
                    </span>
                  );
                default:
                  return <span key={idx}>{tok.value}</span>;
              }
            })}
          </code>
        </pre>
      )}
    </div>
  );
}
