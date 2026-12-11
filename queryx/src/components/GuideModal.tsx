"use client";

import { BookOpen, Database, MessageSquare, ShieldCheck, X } from "lucide-react";

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
  onTryPrompt: (prompt: string) => void;
}

const GUIDE_EXAMPLES = [
  {
    category: "1. Create a database",
    prompt: "Create a new database called store_db and switch to it",
  },
  {
    category: "2. Create tables & sample data",
    prompt:
      "Create customers and orders tables with foreign keys, then insert 4 customers and 6 orders",
  },
  {
    category: "3. Edit schema or records",
    prompt:
      "Add a phone column to customers and update the first customer's email to updated@example.com",
  },
  {
    category: "4. Retrieve & analyze",
    prompt:
      "Show each customer's name, order count, and total amount spent ordered from highest to lowest",
  },
];

export function GuideModal({ open, onClose, onTryPrompt }: GuideModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 dark:bg-black/60 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-xl rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Quick Start Guide
              </h2>
              <p className="text-xs text-[#6B6B73] dark:text-[#9A9AA6]">
                Simple 3-step workflow for talking to MySQL
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6B6B73] dark:text-[#9A9AA6] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-5 overflow-y-auto text-[13px] text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
          <div className="flex gap-3">
            <div className="w-6 h-6 rounded-full bg-[#F3F3F1] dark:bg-[#18181C] border border-[#E5E5E3] dark:border-[#27272E] flex items-center justify-center shrink-0 mt-0.5">
              <Database className="w-3.5 h-3.5 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h3 className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Step 1 — Connect to local or remote MySQL
              </h3>
              <p className="mt-1 text-[#5A5A62] dark:text-[#A1A1AA]">
                Click <strong>Connect MySQL</strong> in the sidebar. Enter your
                host (<code className="font-mono text-xs">127.0.0.1</code> for
                local), port (<code className="font-mono text-xs">3306</code>),
                username, and password. Leave <strong>Database name</strong>{" "}
                blank if you want to browse existing databases or create a brand
                new one through chat.
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <div className="w-6 h-6 rounded-full bg-[#F3F3F1] dark:bg-[#18181C] border border-[#E5E5E3] dark:border-[#27272E] flex items-center justify-center shrink-0 mt-0.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h3 className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Step 2 — Chat in plain English
              </h3>
              <p className="mt-1 text-[#5A5A62] dark:text-[#A1A1AA]">
                QueryX reads your live tables and columns automatically so you
                can speak naturally—create databases, build tables, insert or
                edit rows, or ask analytical questions. You can also prefix a
                message with <code className="font-mono text-xs">/sql </code> to
                run raw SQL directly without calling the AI.
              </p>
              <div className="mt-3 space-y-2">
                {GUIDE_EXAMPLES.map((ex) => (
                  <button
                    key={ex.category}
                    type="button"
                    onClick={() => {
                      onTryPrompt(ex.prompt);
                      onClose();
                    }}
                    className="w-full text-left rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] px-3 py-2 transition-colors"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B6B73] dark:text-[#9A9AA6]">
                      {ex.category}
                    </div>
                    <div className="mt-0.5 text-[13px] text-[#111113] dark:text-[#F4F4F6]">
                      “{ex.prompt}”
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <div className="w-6 h-6 rounded-full bg-[#F3F3F1] dark:bg-[#18181C] border border-[#E5E5E3] dark:border-[#27272E] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h3 className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Step 3 — Safety & SQL control
              </h3>
              <p className="mt-1 text-[#5A5A62] dark:text-[#A1A1AA]">
                In <strong>Balanced</strong> mode (default), reads, creates,
                inserts, and targeted updates run seamlessly, while destructive
                operations (<code className="font-mono text-xs">DROP</code>,{" "}
                <code className="font-mono text-xs">TRUNCATE</code>,{" "}
                <code className="font-mono text-xs">DELETE</code>, or{" "}
                <code className="font-mono text-xs">UPDATE</code> without{" "}
                <code className="font-mono text-xs">WHERE</code>) pause for a
                1-click confirmation. You can also edit any generated SQL inline
                and re-run it.
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
