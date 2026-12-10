"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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
} from "@/types";
import { Sidebar } from "@/components/Sidebar";
import { ChatMessage } from "@/components/ChatMessage";
import { ConnectionModal } from "@/components/ConnectionModal";
import { AiSettingsModal } from "@/components/AiSettingsModal";
import { GuideModal } from "@/components/GuideModal";
import { detectChartRequest } from "@/lib/chart-utils";

const STORAGE_CONVERSATIONS = "queryx_conversations_v1";
const STORAGE_PROFILES = "queryx_profiles_v1";
const STORAGE_AI_CONFIG = "queryx_ai_config_v1";
const STORAGE_SAFETY_MODE = "queryx_safety_mode_v1";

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

  // Modals
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  const threadBottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load persisted client preferences + check server connection/env status
  useEffect(() => {
    try {
      const rawConvs = localStorage.getItem(STORAGE_CONVERSATIONS);
      if (rawConvs) {
        const parsed = JSON.parse(rawConvs) as Conversation[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setConversations(parsed);
          setActiveConvId(parsed[0].id);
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
    const userMsg: ChatMessageType = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      content: prompt,
      createdAt: Date.now(),
    };

    const priorHistory = activeConversation.messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => {
        if (m.role === "user") {
          return { role: "user" as const, content: m.content };
        }
        const sqlSummary =
          m.statements?.map((s) => s.sql).join("\n") ?? "";
        return {
          role: "assistant" as const,
          content: sqlSummary
            ? `${m.content}\nSQL:\n${sqlSummary}`
            : m.content,
        };
      });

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

        const assistantMsg: ChatMessageType = {
          id: `msg_${Date.now()}_a`,
          role: "assistant",
          content: "Executed direct SQL statement.",
          createdAt: Date.now(),
          statements: data.statements,
          results: data.results,
          chart: detectChartRequest(rawSql) ?? undefined,
          status: data.status,
        };

        updateConversation(convId, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: [...c.messages, assistantMsg],
        }));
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

        const assistantMsg: ChatMessageType = {
          id: `msg_${Date.now()}_a`,
          role: "assistant",
          content: data.reply,
          createdAt: Date.now(),
          statements: data.statements,
          results: data.results,
          chart: data.chart ?? detectChartRequest(prompt) ?? undefined,
          status: data.status,
        };

        updateConversation(convId, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: [...c.messages, assistantMsg],
        }));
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

      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                statements: data.statements,
                results: data.results,
                status: data.status,
              }
            : m
        ),
      }));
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

      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.map((m) => {
          if (m.id !== messageId || !m.statements) return m;
          const nextStatements = [...m.statements];
          if (data.statements?.[0]) {
            nextStatements[stmtIndex] = data.statements[0];
          }
          const nextResults = [...(m.results ?? [])];
          if (data.results?.[0]) {
            nextResults[stmtIndex] = data.results[0];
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
      const result = data.result;
      const assistantMsg: ChatMessageType = {
        id: `msg_${Date.now()}_a`,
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
        results: [result],
        status: "executed",
      };
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...c.messages, assistantMsg],
      }));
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const messages = activeConversation?.messages ?? [];

  return (
    <div className="h-screen w-full flex bg-white text-[#111113] overflow-hidden">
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
      <div className="flex-1 min-w-0 flex flex-col h-full bg-white">
        {/* Top Bar */}
        <header className="h-13 shrink-0 px-4 border-b border-[#E5E5E3] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 768) {
                  setMobileSidebarOpen((v) => !v);
                } else {
                  setDesktopSidebarOpen((v) => !v);
                }
              }}
              className="p-1.5 rounded-lg text-[#5A5A62] hover:text-[#111113] hover:bg-[#F3F3F1] transition-colors"
              title="Toggle sidebar"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] hover:bg-[#EFEFED] px-2.5 py-1 text-xs font-medium text-[#111113] transition-colors truncate"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  connection ? "bg-[#059669]" : "bg-[#D4D4D0]"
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
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] px-2 py-1 text-xs text-[#5A5A62]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B6B73]" />
              <select
                value={safetyMode}
                onChange={(e) => setSafetyMode(e.target.value as SafetyMode)}
                aria-label="Execution safety mode"
                className="bg-transparent text-xs font-medium text-[#111113] focus:outline-none cursor-pointer"
              >
                <option value="balanced">Balanced safety</option>
                <option value="confirm_all">Confirm writes</option>
                <option value="auto_all">Auto-run all</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F8F8F7] px-2.5 py-1 text-xs font-medium text-[#3F3F46] transition-colors"
            >
              <Cpu className="w-3.5 h-3.5 text-[#6B6B73]" />
              <span className="hidden sm:inline font-mono">
                {aiConfig.model}
              </span>
              <span className="sm:hidden">AI</span>
            </button>

            <button
              type="button"
              onClick={() => setGuideModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#F8F8F7] px-2.5 py-1 text-xs font-medium text-[#3F3F46] transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#6B6B73]" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          </div>
        </header>

        {/* Thread Area */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="max-w-3xl mx-auto py-8">
            {messages.length === 0 ? (
              <div className="pt-8 pb-6 space-y-8">
                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#111113]">
                    Talk to your MySQL database
                  </h1>
                  <p className="text-[15px] text-[#5A5A62] leading-relaxed max-w-xl">
                    Create databases, design tables, edit records, and retrieve
                    answers in plain English—without writing boilerplate SQL.
                  </p>
                </div>

                {/* Simple 2-step readiness bar when needed */}
                {(!connection || !isAiReady || connectionError) && (
                  <div className="rounded-2xl border border-[#E5E5E3] bg-[#F8F8F7] p-4 space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6B73]">
                      Get started in 2 quick steps
                    </div>
                    {connectionError && (
                      <div className="text-xs text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                        {connectionError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setConnectModalOpen(true)}
                        className="flex items-center justify-between rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-3 text-left hover:border-[#D4D4D0] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Database className="w-4 h-4 text-[#111113] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#111113]">
                              1. Connect MySQL
                            </div>
                            <div className="text-[11px] text-[#6B6B73] truncate">
                              {connection
                                ? `${connection.user}@${connection.host}`
                                : "Localhost or remote host"}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            connection
                              ? "bg-[#ECFDF5] text-[#059669]"
                              : "bg-[#F3F3F1] text-[#5A5A62]"
                          }`}
                        >
                          {connection ? "Ready" : "Setup"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAiModalOpen(true)}
                        className="flex items-center justify-between rounded-xl border border-[#E5E5E3] bg-white px-3.5 py-3 text-left hover:border-[#D4D4D0] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Cpu className="w-4 h-4 text-[#111113] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#111113]">
                              2. Configure AI Model
                            </div>
                            <div className="text-[11px] text-[#6B6B73] truncate">
                              {aiConfig.provider} · {aiConfig.model}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            isAiReady
                              ? "bg-[#ECFDF5] text-[#059669]"
                              : "bg-[#FFFBEB] text-[#B45309]"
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
                  <div className="text-xs font-medium text-[#8E8E95]">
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
                        className="group rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#F8F8F7] hover:border-[#D4D4D0] px-4 py-3 text-left transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#111113]">
                          {item.label}
                        </div>
                        <div className="mt-1 text-[13px] text-[#5A5A62] leading-snug">
                          “{item.prompt}”
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg) => (
                  <ChatMessage
                    key={msg.id}
                    message={msg}
                    isExecuting={executingMsgId === msg.id}
                    onConfirmExecute={handleConfirmExecute}
                    onCancelPending={handleCancelPending}
                    onRunEditedSql={handleRunEditedSql}
                  />
                ))}

                {sending && (
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-[#111113] text-white flex items-center justify-center font-mono text-[10px] font-bold shrink-0">
                      QX
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E3] bg-[#F8F8F7] px-3.5 py-2 text-xs text-[#5A5A62]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#111113]" />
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
        <footer className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-white">
          <div className="max-w-3xl mx-auto">
            <div className="rounded-2xl border border-[#D4D4D0] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] focus-within:border-[#111113] transition-colors">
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
                className="w-full resize-none bg-transparent px-4 pt-3 pb-1 text-[14px] text-[#111113] placeholder:text-[#9CA3AF] focus:outline-none max-h-40"
              />
              <div className="flex items-center justify-between px-3 pb-2.5 pt-1">
                <div className="text-[11px] text-[#8E8E95]">
                  <span className="hidden sm:inline">
                    Enter to send · Shift+Enter for new line ·{" "}
                  </span>
                  <span>
                    Prefix <code className="font-mono text-[#5A5A62]">/sql</code>{" "}
                    for raw SQL
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={sending || !input.trim()}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#111113] text-white hover:bg-[#27272A] disabled:bg-[#E5E5E3] disabled:text-[#9CA3AF] transition-colors"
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
