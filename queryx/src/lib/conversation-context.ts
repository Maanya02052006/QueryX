import type { ChatMessage, StatementExecutionResult } from "@/types";
import type { ChatTurnInput } from "@/lib/llm";

const MAX_HISTORY_MESSAGES = 10;
const MAX_RECENT_SAMPLE_ROWS = 15;
const MAX_OLDER_SAMPLE_ROWS = 5;

const FOLLOW_UP_REFERENCE_REGEX =
  /\b(?:those|them|these|that\s+(?:year|month|day|week|date|group|address|city|state|country|category|type|dept|department|blood\s*group|grade|class|table|one|result|results|record|records|student|students|customer|customers|order|orders|value|values)|the\s+(?:highest|lowest|largest|smallest|top|bottom|biggest|same|above|previous|prior|last|first|second|next)\s+(?:one|ones|year|month|group|category|address|city|result|row)|previous\s+(?:result|results|query|output|year|month|table|step)|last\s+(?:result|results|query|output|year|month)|from\s+that|for\s+that|with\s+that|by\s+that|compare\s+(?:it|them|this|that|the\s+results?|with\s+the\s+previous)|now\s+(?:group|filter|sort|order|show|limit|count|break|split|compare))\b/i;

const CONTINUATION_PREFIX_REGEX =
  /^(?:now|also|and|then|instead|what\s+about|how\s+about|which\s+(?:one|year|month|group|address|city|category)|show\s+only|filter\s+(?:by|to|for)|group\s+(?:them|it|those|these)|sort\s+(?:them|it|those|these)|order\s+(?:them|it|those|these)|compare\s+(?:the\s+results?|with|to|it|them))\b/i;

const DANGLING_CONTEXT_REGEX =
  /\b(?:those|them|these\s+results?|that\s+(?:year|month|day|group|address|city|category|table|one|result|record|student|value)|the\s+(?:highest|lowest|largest|smallest|top|bottom|same|above|previous|prior)\s+(?:one|ones|result|query|year)|previous\s+(?:result|results|query|output|year)|compare\s+(?:it|them|this|that|the\s+results?)\s+with\s+the\s+previous)\b/i;

function truncateCellForHistory(val: unknown, maxLen = 60): unknown {
  if (typeof val === "string" && val.length > maxLen) {
    return `${val.slice(0, maxLen - 1)}…`;
  }
  return val;
}

function summarizeResultForHistory(
  result: StatementExecutionResult,
  maxSampleRows: number
): string {
  if (!result.success) {
    return `Status: Failed (${result.error || "MySQL error"})`;
  }

  if (Array.isArray(result.rows)) {
    const rowCount = result.rows.length;
    const totalReturned = result.totalReturned ?? rowCount;
    const columns =
      result.columns && result.columns.length > 0
        ? result.columns
        : rowCount > 0
        ? Object.keys(result.rows[0])
        : [];

    const parts: string[] = [
      `Returned ${rowCount} row(s)${
        result.truncated ? ` (truncated from ${totalReturned})` : ""
      }`,
    ];
    if (columns.length > 0) {
      parts.push(`Columns: ${columns.join(", ")}`);
    }

    if (rowCount > 0) {
      const sample = result.rows.slice(0, maxSampleRows).map((row) => {
        const compact: Record<string, unknown> = {};
        for (const col of columns) {
          compact[col] = truncateCellForHistory(row[col]);
        }
        return compact;
      });
      parts.push(`Result sample: ${JSON.stringify(sample)}`);
    }

    if (result.insights?.summary) {
      parts.push(`Insights summary: ${result.insights.summary}`);
    }

    return parts.join("\n");
  }

  if (result.switchedDatabase) {
    return `Switched active database to \`${result.switchedDatabase}\``;
  }
  if (typeof result.affectedRows === "number") {
    return `Executed (${result.affectedRows} row(s) affected)`;
  }
  return "Executed successfully";
}

/**
 * Determine whether the current conversation already has prior query/SQL context.
 */
export function hasPriorQueryContext(messages: ChatMessage[]): boolean {
  return messages.some(
    (m) =>
      !m.error &&
      m.role === "assistant" &&
      ((m.statements && m.statements.length > 0) ||
        (m.results && m.results.length > 0))
  );
}

/**
 * Detect whether a user prompt is a follow-up question in the current chat.
 */
export function isFollowUpQuestion(
  prompt: string,
  priorMessages: ChatMessage[]
): boolean {
  const trimmed = prompt.trim();
  if (!trimmed || !hasPriorQueryContext(priorMessages)) {
    return false;
  }
  return (
    FOLLOW_UP_REFERENCE_REGEX.test(trimmed) ||
    CONTINUATION_PREFIX_REGEX.test(trimmed)
  );
}

/**
 * Detect whether the user sent a context-dependent follow-up prompt in an
 * isolated/empty chat that has no prior query context yet.
 */
export function hasMissingFollowUpContext(
  prompt: string,
  priorMessages: ChatMessage[]
): boolean {
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  if (hasPriorQueryContext(priorMessages)) return false;
  return DANGLING_CONTEXT_REGEX.test(trimmed);
}

/**
 * Build conversation-scoped LLM history including previous user questions,
 * generated SQL statements, and compact actual result summaries.
 */
export function buildConversationHistory(
  messages: ChatMessage[]
): ChatTurnInput[] {
  const relevant = messages
    .filter((m) => !m.error && m.content.trim().length > 0)
    .slice(-MAX_HISTORY_MESSAGES);

  // Find index of last assistant message with results so it gets more sample rows
  let lastAssistantWithResultsIdx = -1;
  for (let i = relevant.length - 1; i >= 0; i--) {
    const m = relevant[i];
    if (m.role === "assistant" && m.results && m.results.length > 0) {
      lastAssistantWithResultsIdx = i;
      break;
    }
  }

  const turns: ChatTurnInput[] = [];
  for (let i = 0; i < relevant.length; i++) {
    const m = relevant[i];
    if (m.role === "user") {
      turns.push({ role: "user", content: m.content });
      continue;
    }

    const blocks: string[] = [m.content];
    const statements = m.statements ?? [];
    const results = m.results ?? [];
    const maxSampleRows =
      i === lastAssistantWithResultsIdx
        ? MAX_RECENT_SAMPLE_ROWS
        : MAX_OLDER_SAMPLE_ROWS;

    if (statements.length > 0) {
      const stmtSummaries = statements.map((stmt, sIdx) => {
        const res = results[sIdx];
        const lines = [`SQL (${sIdx + 1}): ${stmt.sql}`];
        if (m.status === "cancelled") {
          lines.push("Status: Execution cancelled by user");
        } else if (m.status === "pending_confirmation" && !res) {
          lines.push("Status: Pending user confirmation (not yet executed)");
        } else if (res) {
          lines.push(summarizeResultForHistory(res, maxSampleRows));
        }
        return lines.join("\n");
      });
      blocks.push(stmtSummaries.join("\n\n"));
    }

    turns.push({
      role: "assistant",
      content: blocks.join("\n"),
    });
  }

  // Ensure history starts with a user turn for clean alternation across all providers
  while (turns.length > 0 && turns[0].role !== "user") {
    turns.shift();
  }

  return turns;
}
