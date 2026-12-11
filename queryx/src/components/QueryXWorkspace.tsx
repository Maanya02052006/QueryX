"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Cpu,
  Database,
  Loader2,
  PanelLeft,
  ShieldCheck,
} from "lucide-react";
import type {
  AiConfig,
  ChatMessage as ChatMessageType,
  Conversation,
  DatabaseSchema,
  EnvAiStatus,
  SafetyMode,
  SanitizedConnection,
  SavedConnectionProfile,
  StatementExecutionResult,
} from "@/types";
import { Sidebar } from "@/components/Sidebar";
import { ChatMessage } from "@/components/ChatMessage";
import { ConnectionModal } from "@/components/ConnectionModal";
import { AiSettingsModal } from "@/components/AiSettingsModal";
import { GuideModal } from "@/components/GuideModal";
import { detectChartRequest } from "@/lib/chart-utils";
import {
  buildEmptyResultInsights,
  buildResultInsightsKey,
} from "@/lib/insights-utils";
import {
  buildConversationHistory,
  hasMissingFollowUpContext,
  isFollowUpQuestion,
} from "@/lib/conversation-context";
import {
  STORAGE_ACTIVE_CONVERSATION,
  STORAGE_AI_CONFIG,
  STORAGE_CONVERSATIONS,
  STORAGE_PROFILES,
  STORAGE_SAFETY_MODE,
} from "@/lib/dashboard-utils";

const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "gemini",
  model: "gemini-2.5-flash",
};

const STARTER_PROMPTS = [
  {
    label: "Create database",
    prompt: "Create a new database called shop_db and switch to it",
  },
  {
    label: "Create tables",
    prompt:
      "Create customers and orders tables with foreign keys and insert 5 sample records into each",
  },
  {
    label: "Edit data",
    prompt:
      "Add a phone column to customers and update the first customer's email to hello@example.com",
  },
  {
    label: "Retrieve & analyze",
    prompt:
      "Show all customers with their total orders and total amount spent, sorted highest first",
  },
];

const INITIAL_CONVERSATION: Conversation = {
  id: "conv_default",
  title: "New chat",
  updatedAt: 0,
  messages: [],
};

function createEmptyConversation(): Conversation {
  return {
    id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: "New chat",
    updatedAt: Date.now(),
    messages: [],
  };
}

function deriveTitle(prompt: string): string {
  const clean = prompt.replace(/^\/sql\s+/i, "").trim();
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean || "New chat";
}

export function QueryXWorkspace() {
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Connection & Schema state
  const [connection, setConnection] = useState<SanitizedConnection | null>(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [switchingDb, setSwitchingDb] = useState(false);
  const [refreshingSchema, setRefreshingSchema] = useState(false);

  // AI & Safety state
  const [aiConfig, setAiConfig] = useState<AiConfig>(DEFAULT_AI_CONFIG);
  const [envAiStatus, setEnvAiStatus] = useState<EnvAiStatus>({
    openai: false,
    gemini: false,
    anthropic: false,
    ollama: false,
  });
  const [safetyMode, setSafetyMode] = useState<SafetyMode>("balanced");

  // Conversations & Profiles
  const [conversations, setConversations] = useState<Conversation[]>([
    INITIAL_CONVERSATION,
  ]);
  const [activeConvId, setActiveConvId] = useState<string>(
    INITIAL_CONVERSATION.id
  );
  const [savedProfiles, setSavedProfiles] = useState<SavedConnectionProfile[]>(
    []
  );

  // Composer & Execution state
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [executingMsgId, setExecutingMsgId] = useState<string | null>(null);
  const [loadingInsightsKeys, setLoadingInsightsKeys] = useState<
    Record<string, boolean>
  >({});

  // Modals
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  const threadBottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inFlightInsightsRef = useRef<Set<string>>(new Set());

  // Load persisted client preferences + check server connection/env status
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const requestedChatId = searchParams.get("chat");
      const startNew = searchParams.get("new") === "1";
      const storedActiveId = localStorage.getItem(STORAGE_ACTIVE_CONVERSATION);

      const rawConvs = localStorage.getItem(STORAGE_CONVERSATIONS);
      if (rawConvs) {
        const parsed = JSON.parse(rawConvs) as Conversation[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (startNew) {
            const existingEmpty = parsed.find((c) => c.messages.length === 0);
            if (existingEmpty) {
              setConversations(parsed);
              setActiveConvId(existingEmpty.id);
            } else {
              const fresh = createEmptyConversation();
              setConversations([fresh, ...parsed]);
              setActiveConvId(fresh.id);
            }
            window.history.replaceState(null, "", "/workspace");
            setTimeout(() => textareaRef.current?.focus(), 60);
          } else {
            setConversations(parsed);
            const matchedRequested = requestedChatId
              ? parsed.find((c) => c.id === requestedChatId)
              : undefined;
            const matchedStored = storedActiveId
              ? parsed.find((c) => c.id === storedActiveId)
              : undefined;
            setActiveConvId(
              matchedRequested?.id ?? matchedStored?.id ?? parsed[0].id
            );
            if (requestedChatId) {
              window.history.replaceState(null, "", "/workspace");
            }
          }
        }
      }

      const rawProfiles = localStorage.getItem(STORAGE_PROFILES);
      if (rawProfiles) {
        const parsed = JSON.parse(rawProfiles) as SavedConnectionProfile[];
        if (Array.isArray(parsed)) setSavedProfiles(parsed);
      }

      const rawAi = localStorage.getItem(STORAGE_AI_CONFIG);
      if (rawAi) {
        const parsed = JSON.parse(rawAi) as AiConfig;
        if (parsed?.provider) setAiConfig(parsed);
      }

      const rawSafety = localStorage.getItem(STORAGE_SAFETY_MODE);
      if (
        rawSafety === "balanced" ||
        rawSafety === "confirm_all" ||
        rawSafety === "auto_all"
      ) {
        setSafetyMode(rawSafety);
      }
    } catch {
      // ignore localStorage parse failures
    } finally {
      setHydrated(true);
    }

    // Fetch current MySQL session from encrypted cookie
    fetch("/api/connection")
      .then((r) => r.json())
      .then((data) => {
        if (data.connected && data.connection) {
          setConnection(data.connection);
          setSchema(data.schema ?? null);
          setConnectionError(null);
        } else if (data.error) {
          setConnectionError(data.error);
        }
      })
      .catch(() => {});

    // Fetch server env AI provider status
    fetch("/api/ai/status")
      .then((r) => r.json())
      .then((data) => {
        if (data.envConfigured) setEnvAiStatus(data.envConfigured);
      })
      .catch(() => {});
  }, []);

  // Ensure activeConvId always points to an existing conversation
  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0].id);
    }
  }, [activeConvId, conversations]);

  // Persist client states
  useEffect(() => {
    if (!hydrated || !activeConvId) return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_CONVERSATION, activeConvId);
    } catch {
      // ignore
    }
  }, [activeConvId, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_CONVERSATIONS, JSON.stringify(conversations));
    } catch {
      // ignore quota errors
    }
  }, [conversations, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_PROFILES, JSON.stringify(savedProfiles));
    } catch {
      // ignore
    }
  }, [savedProfiles, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_AI_CONFIG, JSON.stringify(aiConfig));
    } catch {
      // ignore
    }
  }, [aiConfig, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_SAFETY_MODE, safetyMode);
    } catch {
      // ignore
    }
  }, [safetyMode, hydrated]);

  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === activeConvId) ?? conversations[0],
    [conversations, activeConvId]
  );

  // Auto-scroll chat thread
  useEffect(() => {
    threadBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConversation?.messages.length, sending]);

  const updateConversation = useCallback(
    (convId: string, updater: (conv: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? updater(c) : c))
      );
    },
    []
  );

  const enrichInitialResults = useCallback(
    (results?: StatementExecutionResult[]): StatementExecutionResult[] | undefined => {
      if (!results) return undefined;
      return results.map((r) => {
        if (r && r.success && Array.isArray(r.rows) && r.rows.length === 0 && !r.insights) {
          return { ...r, insights: buildEmptyResultInsights(r.sql) };
        }
        return r;
      });
    },
    []
  );

  const triggerInsightsForResults = useCallback(
    (params: {
      convId: string;
      messageId: string;
      results?: StatementExecutionResult[];
      userPrompt?: string;
      forceIndices?: number[];
    }) => {
      const { convId, messageId, results, userPrompt, forceIndices } = params;
      if (!results || results.length === 0) return;

      results.forEach((result, idx) => {
        if (!result || !result.success || !Array.isArray(result.rows)) return;
        if (result.rows.length === 0) return;

        const force = Boolean(forceIndices?.includes(idx));
        if (!force && (result.insights || result.insightsError)) return;

        const dedupeKey = buildResultInsightsKey(messageId, idx, result);
        if (inFlightInsightsRef.current.has(dedupeKey)) return;

        const stateKey = `${messageId}:${idx}`;
        inFlightInsightsRef.current.add(dedupeKey);
        setLoadingInsightsKeys((prev) => ({ ...prev, [stateKey]: true }));

        void (async () => {
          try {
            const res = await fetch("/api/insights", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                result: {
                  sql: result.sql,
                  summary: result.summary,
                  kind: result.kind,
                  success: result.success,
                  durationMs: result.durationMs,
                  columns: result.columns,
                  rows: result.rows,
                  totalReturned: result.totalReturned,
                  truncated: result.truncated,
                },
                userPrompt,
                aiConfig,
              }),
            });
            const data = (await res.json()) as {
              ok?: boolean;
              insights?: StatementExecutionResult["insights"];
              error?: string;
            };
            if (!res.ok || !data.ok || !data.insights) {
              throw new Error(
                data.error || "Unable to analyze query results."
              );
            }

            updateConversation(convId, (c) => ({
              ...c,
              messages: c.messages.map((m) => {
                if (m.id !== messageId || !m.results?.[idx]) return m;
                const nextResults = [...m.results];
                nextResults[idx] = {
                  ...nextResults[idx],
                  insights: data.insights,
                  insightsError: undefined,
                };
                return { ...m, results: nextResults };
              }),
            }));
          } catch (err) {
            const errMessage =
              err instanceof Error
                ? err.message
                : "Unable to generate data insights.";
            updateConversation(convId, (c) => ({
              ...c,
              messages: c.messages.map((m) => {
                if (m.id !== messageId || !m.results?.[idx]) return m;
                const nextResults = [...m.results];
                nextResults[idx] = {
                  ...nextResults[idx],
                  insightsError: errMessage,
                };
                return { ...m, results: nextResults };
              }),
            }));
          } finally {
            inFlightInsightsRef.current.delete(dedupeKey);
            setLoadingInsightsKeys((prev) => {
              const next = { ...prev };
              delete next[stateKey];
              return next;
            });
          }
        })();
      });
    },
    [aiConfig, updateConversation]
  );

  const handleNewChat = () => {
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyConversation();
        setActiveConvId(fresh.id);
        return [fresh];
      }
      if (id === activeConvId) {
        setActiveConvId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSwitchDatabase = async (db: string) => {
    setSwitchingDb(true);
    try {
      const res = await fetch("/api/connection", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ database: db || null }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setConnection(data.connection);
        setSchema(data.schema);
      }
    } finally {
      setSwitchingDb(false);
    }
  };

  const handleRefreshSchema = async () => {
    setRefreshingSchema(true);
    try {
      const res = await fetch("/api/schema");
      const data = await res.json();
      if (res.ok && data.ok) {
        setSchema(data.schema);
      }
    } finally {
      setRefreshingSchema(false);
    }
  };

  const handleSaveProfile = (profile: SavedConnectionProfile) => {
    setSavedProfiles((prev) => {
      const filtered = prev.filter((p) => p.id !== profile.id);
      return [profile, ...filtered].slice(0, 10);
    });
  };

  const handleDeleteProfile = (id: string) => {
    setSavedProfiles((prev) => prev.filter((p) => p.id !== id));
  };

  const isAiReady = useMemo(() => {
    if (aiConfig.provider === "ollama") return true;
    if (aiConfig.apiKey?.trim()) return true;
    if (aiConfig.provider === "openai" && envAiStatus.openai) return true;
    if (aiConfig.provider === "gemini" && envAiStatus.gemini) return true;
    if (aiConfig.provider === "anthropic" && envAiStatus.anthropic) return true;
    return false;
  }, [aiConfig, envAiStatus]);

  const sendMessage = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || sending || !activeConversation) return;

    if (!connection) {
      setConnectModalOpen(true);
      return;
    }

    const isRawSql = /^\/sql\s+/i.test(prompt);
    if (!isRawSql && !isAiReady) {
      setAiModalOpen(true);
      return;
    }

    const convId = activeConversation.id;
    const isFollowUp =
      !isRawSql && isFollowUpQuestion(prompt, activeConversation.messages);
    const userMsg: ChatMessageType = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      content: prompt,
      createdAt: Date.now(),
      isFollowUp: isFollowUp || undefined,
    };

    if (!isRawSql && hasMissingFollowUpContext(prompt, activeConversation.messages)) {
      const clarifyMsg: ChatMessageType = {
        id: `msg_${Date.now()}_a`,
        role: "assistant",
        content:
          "I don't have a previous query or result in this chat to reference yet. Please specify which table, metric, or filter you'd like to start with (for example: \"Show the number of students in each year\").",
        createdAt: Date.now(),
        statements: [],
        results: [],
        status: "info",
      };
      updateConversation(convId, (c) => ({
        ...c,
        title: c.messages.length === 0 ? deriveTitle(prompt) : c.title,
        updatedAt: Date.now(),
        messages: [...c.messages, userMsg, clarifyMsg],
      }));
      if (!overridePrompt) setInput("");
      return;
    }

    const priorHistory = buildConversationHistory(activeConversation.messages);

    updateConversation(convId, (c) => ({
      ...c,
      title: c.messages.length === 0 ? deriveTitle(prompt) : c.title,
      updatedAt: Date.now(),
      messages: [...c.messages, userMsg],
    }));

    if (!overridePrompt) setInput("");
    setSending(true);

    try {
      if (isRawSql) {
        const rawSql = prompt.replace(/^\/sql\s+/i, "").trim();
        const res = await fetch("/api/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            statements: [{ sql: rawSql, summary: "Direct SQL" }],
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "SQL execution failed.");
        }

        if (data.connection) setConnection(data.connection);
        if (data.schema) setSchema(data.schema);

        const initialResults = enrichInitialResults(data.results);
        const msgId = `msg_${Date.now()}_a`;
        const assistantMsg: ChatMessageType = {
          id: msgId,
          role: "assistant",
          content: "Executed direct SQL statement.",
          createdAt: Date.now(),
          statements: data.statements,
          results: initialResults,
          chart: detectChartRequest(rawSql) ?? undefined,
          status: data.status,
        };

        updateConversation(convId, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: [...c.messages, assistantMsg],
        }));

        triggerInsightsForResults({
          convId,
          messageId: msgId,
          results: initialResults,
          userPrompt: rawSql,
        });
      } else {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            history: priorHistory,
            aiConfig,
            safetyMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate SQL.");
        }

        if (data.connection) setConnection(data.connection);
        if (data.schema) setSchema(data.schema);

        const initialResults = enrichInitialResults(data.results);
        const msgId = `msg_${Date.now()}_a`;
        const assistantMsg: ChatMessageType = {
          id: msgId,
          role: "assistant",
          content: data.reply,
          createdAt: Date.now(),
          statements: data.statements,
          results: initialResults,
          chart: data.chart ?? detectChartRequest(prompt) ?? undefined,
          status: data.status,
        };

        updateConversation(convId, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: [...c.messages, assistantMsg],
        }));

        triggerInsightsForResults({
          convId,
          messageId: msgId,
          results: initialResults,
          userPrompt: prompt,
        });
      }
    } catch (err) {
      const assistantErr: ChatMessageType = {
        id: `msg_${Date.now()}_err`,
        role: "assistant",
        content: "",
        error: err instanceof Error ? err.message : "Something went wrong.",
        createdAt: Date.now(),
        status: "error",
      };
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...c.messages, assistantErr],
      }));
    } finally {
      setSending(false);
    }
  };

  const handleConfirmExecute = async (messageId: string) => {
    if (!activeConversation) return;
    const msg = activeConversation.messages.find((m) => m.id === messageId);
    if (!msg?.statements || msg.statements.length === 0) return;

    setExecutingMsgId(messageId);
    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statements: msg.statements.map((s) => ({
            sql: s.sql,
            summary: s.summary,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Execution failed.");
      }
      if (data.connection) setConnection(data.connection);
      if (data.schema) setSchema(data.schema);

      const initialResults = enrichInitialResults(data.results);
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                statements: data.statements,
                results: initialResults,
                status: data.status,
              }
            : m
        ),
      }));

      triggerInsightsForResults({
        convId: activeConversation.id,
        messageId,
        results: initialResults,
      });
    } catch (err) {
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                error:
                  err instanceof Error ? err.message : "Execution failed.",
                status: "error",
              }
            : m
        ),
      }));
    } finally {
      setExecutingMsgId(null);
    }
  };

  const handleCancelPending = (messageId: string) => {
    if (!activeConversation) return;
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.id === messageId ? { ...m, status: "cancelled" } : m
      ),
    }));
  };

  const handleRunEditedSql = async (
    messageId: string,
    stmtIndex: number,
    newSql: string
  ) => {
    if (!activeConversation) return;
    const msg = activeConversation.messages.find((m) => m.id === messageId);
    if (!msg?.statements) return;

    setExecutingMsgId(messageId);
    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statements: [
            {
              sql: newSql,
              summary: msg.statements[stmtIndex]?.summary || "Edited SQL",
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Execution failed.");
      if (data.connection) setConnection(data.connection);
      if (data.schema) setSchema(data.schema);

      const editedResults = enrichInitialResults(data.results);

      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) => {
          if (m.id !== messageId || !m.statements) return m;
          const nextStatements = [...m.statements];
          if (data.statements?.[0]) {
            nextStatements[stmtIndex] = data.statements[0];
          }
          const nextResults = [...(m.results ?? [])];
          if (editedResults?.[0]) {
            nextResults[stmtIndex] = editedResults[0];
          }
          const executedCount = nextResults.filter(Boolean).length;
          const anyError = nextResults.some((r) => r && !r.success);
          const nextStatus = anyError
            ? "error"
            : executedCount >= nextStatements.length
            ? "executed"
            : m.status === "pending_confirmation"
            ? "pending_confirmation"
            : "executed";

          return {
            ...m,
            statements: nextStatements,
            results: nextResults,
            status: nextStatus,
          };
        }),
      }));

      if (editedResults?.[0]) {
        const targetedResults: StatementExecutionResult[] = [];
        targetedResults[stmtIndex] = editedResults[0];
        triggerInsightsForResults({
          convId: activeConversation.id,
          messageId,
          results: targetedResults,
          forceIndices: [stmtIndex],
        });
      }
    } catch (err) {
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                error: err instanceof Error ? err.message : "Failed to run SQL.",
              }
            : m
        ),
      }));
    } finally {
      setExecutingMsgId(null);
    }
  };

  const handlePreviewTable = async (tableName: string) => {
    if (!activeConversation) return;
    const convId = activeConversation.id;
    const userMsg: ChatMessageType = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      content: `Preview first 50 rows of \`${tableName}\``,
      createdAt: Date.now(),
    };

    updateConversation(convId, (c) => ({
      ...c,
      title: c.messages.length === 0 ? `Preview ${tableName}` : c.title,
      updatedAt: Date.now(),
      messages: [...c.messages, userMsg],
    }));

    setSending(true);
    try {
      const res = await fetch("/api/schema", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table: tableName, limit: 50 }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not preview table.");
      }
      const initialResults = enrichInitialResults([data.result]);
      const result = initialResults?.[0] ?? data.result;
      const msgId = `msg_${Date.now()}_a`;
      const assistantMsg: ChatMessageType = {
        id: msgId,
        role: "assistant",
        content: `Showing up to 50 rows from \`${tableName}\`.`,
        createdAt: Date.now(),
        statements: [
          {
            sql: result.sql,
            summary: `Preview ${tableName}`,
            kind: "read",
            requiresConfirmation: false,
          },
        ],
        results: initialResults ?? [result],
        status: "executed",
      };
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...c.messages, assistantMsg],
      }));

      triggerInsightsForResults({
        convId,
        messageId: msgId,
        results: initialResults ?? [result],
        userPrompt: `Preview rows of ${tableName}`,
      });
    } catch (err) {
      const assistantErr: ChatMessageType = {
        id: `msg_${Date.now()}_err`,
        role: "assistant",
        content: "",
        error: err instanceof Error ? err.message : "Could not preview table.",
        createdAt: Date.now(),
        status: "error",
      };
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...c.messages, assistantErr],
      }));
    } finally {
      setSending(false);
    }
  };

  const handleRetryInsights = useCallback(
    (messageId: string, stmtIndex: number) => {
      if (!activeConversation) return;
      const msgIdx = activeConversation.messages.findIndex(
        (m) => m.id === messageId
      );
      if (msgIdx === -1) return;
      const msg = activeConversation.messages[msgIdx];
      const result = msg.results?.[stmtIndex];
      if (!result) return;

      const prevUserPrompt = [...activeConversation.messages.slice(0, msgIdx)]
        .reverse()
        .find((m) => m.role === "user")?.content;

      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) => {
          if (m.id !== messageId || !m.results?.[stmtIndex]) return m;
          const nextResults = [...m.results];
          nextResults[stmtIndex] = {
            ...nextResults[stmtIndex],
            insightsError: undefined,
          };
          return { ...m, results: nextResults };
        }),
      }));

      triggerInsightsForResults({
        convId: activeConversation.id,
        messageId,
        results: msg.results,
        userPrompt: prevUserPrompt,
        forceIndices: [stmtIndex],
      });
    },
    [activeConversation, triggerInsightsForResults, updateConversation]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const messages = activeConversation?.messages ?? [];

  return (
    <div className="h-full w-full flex bg-white dark:bg-[#0C0C0E] text-[#111113] dark:text-[#F4F4F6] overflow-hidden">
      <Sidebar
        desktopOpen={desktopSidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        connection={connection}
        schema={schema}
        aiConfig={aiConfig}
        conversations={conversations}
        activeConversationId={activeConversation?.id ?? ""}
        switchingDb={switchingDb}
        refreshingSchema={refreshingSchema}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => setActiveConvId(id)}
        onDeleteConversation={handleDeleteConversation}
        onOpenConnect={() => setConnectModalOpen(true)}
        onOpenAiSettings={() => setAiModalOpen(true)}
        onOpenGuide={() => setGuideModalOpen(true)}
        onSwitchDatabase={handleSwitchDatabase}
        onRefreshSchema={handleRefreshSchema}
        onPreviewTable={handlePreviewTable}
      />

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full bg-white dark:bg-[#0C0C0E]">
        {/* Workspace Toolbar */}
        <div className="h-12 shrink-0 px-3 sm:px-4 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#FAFAFA] dark:bg-[#111114] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] px-2 py-1 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:text-[#111113] dark:hover:text-[#F4F4F6] transition-colors shrink-0"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 768) {
                  setMobileSidebarOpen((v) => !v);
                } else {
                  setDesktopSidebarOpen((v) => !v);
                }
              }}
              className="inline-flex items-center gap-1.5 p-1.5 rounded-lg text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] transition-colors shrink-0"
              title="Toggle schema & chats sidebar"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <div className="hidden lg:flex items-center gap-1.5 min-w-0 pr-1">
              <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] shrink-0">
                Query Workspace
              </span>
              {activeConversation?.title && (
                <>
                  <span className="text-[#D4D4D0] dark:text-[#363640]">·</span>
                  <span className="text-xs text-[#6B6B73] dark:text-[#9A9AA6] truncate max-w-[160px]">
                    {activeConversation.title}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] px-2.5 py-1 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors truncate"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  connection ? "bg-[#059669]" : "bg-[#D4D4D0] dark:bg-[#52525B]"
                }`}
              />
              <span className="truncate">
                {connection
                  ? schema?.database
                    ? `MySQL · ${schema.database}`
                    : `MySQL · ${connection.host} (no DB)`
                  : "Not connected"}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-2 py-1 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              <select
                value={safetyMode}
                onChange={(e) => setSafetyMode(e.target.value as SafetyMode)}
                aria-label="Execution safety mode"
                className="bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer dark:[color-scheme:dark]"
              >
                <option value="balanced">Balanced safety</option>
                <option value="confirm_all">Confirm writes</option>
                <option value="auto_all">Auto-run all</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] px-2.5 py-1 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
            >
              <Cpu className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              <span className="hidden sm:inline font-mono">
                {aiConfig.model}
              </span>
              <span className="sm:hidden">AI</span>
            </button>

            <button
              type="button"
              onClick={() => setGuideModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F3F3F1] dark:hover:bg-[#1F1F24] px-2.5 py-1 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          </div>
        </div>

        {/* Thread Area */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="max-w-3xl mx-auto py-8">
            {messages.length === 0 ? (
              <div className="pt-8 pb-6 space-y-8">
                <div className="space-y-2">
                  <h2 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
                    Talk to your MySQL database
                  </h2>
                  <p className="text-[15px] text-[#5A5A62] dark:text-[#A1A1AA] leading-relaxed max-w-xl">
                    Create databases, design tables, edit records, and retrieve
                    answers in plain English—without writing boilerplate SQL.
                  </p>
                </div>

                {/* Simple 2-step readiness bar when needed */}
                {(!connection || !isAiReady || connectionError) && (
                  <div className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] p-4 space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
                      Get started in 2 quick steps
                    </div>
                    {connectionError && (
                      <div className="text-xs text-[#DC2626] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#450A0A]/40 border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg px-3 py-2">
                        {connectionError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setConnectModalOpen(true)}
                        className="flex items-center justify-between rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3.5 py-3 text-left hover:border-[#D4D4D0] dark:hover:border-[#363640] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Database className="w-4 h-4 text-[#111113] dark:text-[#F4F4F6] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                              1. Connect MySQL
                            </div>
                            <div className="text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] truncate">
                              {connection
                                ? `${connection.user}@${connection.host}`
                                : "Localhost or remote host"}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            connection
                              ? "bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#059669] dark:text-[#34D399]"
                              : "bg-[#F3F3F1] dark:bg-[#222228] text-[#5A5A62] dark:text-[#A1A1AA]"
                          }`}
                        >
                          {connection ? "Ready" : "Setup"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAiModalOpen(true)}
                        className="flex items-center justify-between rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3.5 py-3 text-left hover:border-[#D4D4D0] dark:hover:border-[#363640] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Cpu className="w-4 h-4 text-[#111113] dark:text-[#F4F4F6] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                              2. Configure AI Model
                            </div>
                            <div className="text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] truncate">
                              {aiConfig.provider} · {aiConfig.model}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            isAiReady
                              ? "bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#059669] dark:text-[#34D399]"
                              : "bg-[#FFFBEB] dark:bg-[#78350F]/40 text-[#B45309] dark:text-[#FBBF24]"
                          }`}
                        >
                          {isAiReady ? "Ready" : "Add key"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Practical prompt starters */}
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-[#8E8E95] dark:text-[#71717A]">
                    Try asking
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {STARTER_PROMPTS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setInput(item.prompt);
                          textareaRef.current?.focus();
                        }}
                        className="group rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F8F8F7] dark:hover:bg-[#1A1A1F] hover:border-[#D4D4D0] dark:hover:border-[#363640] px-4 py-3 text-left transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          {item.label}
                        </div>
                        <div className="mt-1 text-[13px] text-[#5A5A62] dark:text-[#A1A1AA] leading-snug">
                          “{item.prompt}”
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg, mIdx) => {
                  const precedingUserQuestion =
                    msg.role === "assistant"
                      ? [...messages.slice(0, mIdx)]
                          .reverse()
                          .find((m) => m.role === "user")?.content
                      : undefined;
                  return (
                    <ChatMessage
                      key={msg.id}
                      message={msg}
                      conversationId={activeConversation?.id}
                      conversationTitle={activeConversation?.title}
                      userQuestion={precedingUserQuestion}
                      databaseName={
                        schema?.database ?? connection?.database ?? null
                      }
                      isExecuting={executingMsgId === msg.id}
                      loadingInsightsKeys={loadingInsightsKeys}
                      onConfirmExecute={handleConfirmExecute}
                      onCancelPending={handleCancelPending}
                      onRunEditedSql={handleRunEditedSql}
                      onRetryInsights={handleRetryInsights}
                    />
                  );
                })}

                {sending && (
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                      QX
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] px-3.5 py-2 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#111113] dark:text-[#F4F4F6]" />
                      <span>Translating & running query…</span>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={threadBottomRef} />
          </div>
        </main>

        {/* Bottom Composer */}
        <footer className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-white dark:bg-[#0C0C0E]">
          <div className="max-w-3xl mx-auto">
            <div className="rounded-2xl border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#141417] shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:shadow-none focus-within:border-[#1D4ED8] dark:focus-within:border-[#3B82F6] transition-colors">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                placeholder={
                  connection
                    ? schema?.database
                      ? `Ask anything about \`${schema.database}\`—create tables, insert, update, or query…`
                      : "Ask to create a new database, switch databases, or inspect existing ones…"
                    : "Connect MySQL first, then describe what you want to create or query…"
                }
                className="w-full resize-none bg-transparent px-4 pt-3 pb-1 text-[14px] text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none max-h-40"
              />
              <div className="flex items-center justify-between px-3 pb-2.5 pt-1">
                <div className="text-[11px] text-[#8E8E95] dark:text-[#71717A]">
                  <span className="hidden sm:inline">
                    Enter to send · Shift+Enter for new line ·{" "}
                  </span>
                  <span>
                    Prefix{" "}
                    <code className="font-mono text-[#5A5A62] dark:text-[#A1A1AA]">
                      /sql
                    </code>{" "}
                    for raw SQL
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={sending || !input.trim()}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB] disabled:bg-[#E5E5E3] dark:disabled:bg-[#27272E] disabled:text-[#9CA3AF] dark:disabled:text-[#71717A] transition-colors"
                  aria-label="Send message"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUp className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </footer>
      </div>

      {/* Modals */}
      {connectModalOpen && (
        <ConnectionModal
          onClose={() => setConnectModalOpen(false)}
          activeConnection={connection}
          savedProfiles={savedProfiles}
          onSaveProfile={handleSaveProfile}
          onDeleteProfile={handleDeleteProfile}
          onConnected={(conn, nextSchema) => {
            setConnection(conn);
            setSchema(nextSchema);
            setConnectionError(null);
          }}
          onDisconnected={() => {
            setConnection(null);
            setSchema(null);
          }}
        />
      )}

      {aiModalOpen && (
        <AiSettingsModal
          onClose={() => setAiModalOpen(false)}
          config={aiConfig}
          envStatus={envAiStatus}
          onSave={(next) => setAiConfig(next)}
        />
      )}

      <GuideModal
        open={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
        onTryPrompt={(prompt) => {
          setInput(prompt);
          textareaRef.current?.focus();
        }}
      />
    </div>
  );
}
