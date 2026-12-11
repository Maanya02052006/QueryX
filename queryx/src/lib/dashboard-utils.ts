import type { Conversation } from "@/types";

export const STORAGE_CONVERSATIONS = "queryx_conversations_v1";
export const STORAGE_ACTIVE_CONVERSATION = "queryx_active_conv_v1";
export const STORAGE_PROFILES = "queryx_profiles_v1";
export const STORAGE_AI_CONFIG = "queryx_ai_config_v1";
export const STORAGE_SAFETY_MODE = "queryx_safety_mode_v1";

export interface RecentQueryActivityItem {
  id: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  statementIndex: number;
  userQuestion?: string;
  sql: string;
  success: boolean;
  error?: string;
  durationMs: number;
  rowCount?: number;
  affectedRows?: number;
  hasChart: boolean;
  hasInsights: boolean;
  timestamp: number | null;
}

export interface DashboardSummary {
  totalQueries: number;
  successfulQueries: number;
  failedQueries: number;
  conversationCount: number;
  reportReadyCount: number;
  recentActivity: RecentQueryActivityItem[];
}

/**
 * Derive dashboard statistics and recent query activity strictly from
 * existing persisted QueryX conversations without inventing numbers.
 */
export function computeDashboardSummary(
  conversations: Conversation[],
  maxRecent = 8
): DashboardSummary {
  let totalQueries = 0;
  let successfulQueries = 0;
  let failedQueries = 0;
  let reportReadyCount = 0;
  const activity: RecentQueryActivityItem[] = [];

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

        totalQueries++;
        if (res.success) {
          successfulQueries++;
          if (Array.isArray(res.rows)) {
            reportReadyCount++;
          }
        } else {
          failedQueries++;
        }

        const timestamp =
          typeof msg.createdAt === "number" && msg.createdAt > 0
            ? msg.createdAt
            : typeof conv.updatedAt === "number" && conv.updatedAt > 0
            ? conv.updatedAt
            : null;

        activity.push({
          id: `${conv.id}:${msg.id}:${sIdx}`,
          conversationId: conv.id,
          conversationTitle: conv.title || "Untitled chat",
          messageId: msg.id,
          statementIndex: sIdx,
          userQuestion: precedingUserQuestion,
          sql: res.sql || msg.statements?.[sIdx]?.sql || "",
          success: res.success,
          error: res.error,
          durationMs: res.durationMs,
          rowCount: Array.isArray(res.rows) ? res.rows.length : undefined,
          affectedRows:
            typeof res.affectedRows === "number" ? res.affectedRows : undefined,
          hasChart: Boolean(
            msg.chart && res.success && Array.isArray(res.rows) && res.rows.length > 0
          ),
          hasInsights: Boolean(res.insights),
          timestamp,
        });
      }
    }
  }

  activity.sort((a, b) => {
    const ta = a.timestamp ?? 0;
    const tb = b.timestamp ?? 0;
    if (tb !== ta) return tb - ta;
    return b.statementIndex - a.statementIndex;
  });

  const nonEmptyConversations = conversations.filter(
    (c) => Array.isArray(c.messages) && c.messages.length > 0
  ).length;

  return {
    totalQueries,
    successfulQueries,
    failedQueries,
    conversationCount: nonEmptyConversations,
    reportReadyCount,
    recentActivity: activity.slice(0, maxRecent),
  };
}
