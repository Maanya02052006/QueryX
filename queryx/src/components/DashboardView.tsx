"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  FolderOpen,
  Plus,
  Settings,
  Sparkles,
  TerminalSquare,
  XCircle,
} from "lucide-react";
import type {
  AiConfig,
  Conversation,
  DatabaseSchema,
  EnvAiStatus,
  SanitizedConnection,
  SavedConnectionProfile,
} from "@/types";
import {
  computeDashboardSummary,
  STORAGE_AI_CONFIG,
  STORAGE_CONVERSATIONS,
  STORAGE_PROFILES,
} from "@/lib/dashboard-utils";
import { ConnectionModal } from "@/components/ConnectionModal";
import { AiSettingsModal } from "@/components/AiSettingsModal";

const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "gemini",
  model: "gemini-2.5-flash",
};

const storageListeners = new Set<() => void>();

function notifyStorageChange() {
  for (const listener of storageListeners) {
    listener();
  }
}

function subscribeStorage(listener: () => void) {
  storageListeners.add(listener);
  const onStorage = () => listener();
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    storageListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function readLocalStorageItem(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const emptySubscribe = () => () => {};

function formatActivityTime(ts: number | null): string {
  if (!ts || ts <= 0) return "Timestamp unavailable";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "Timestamp unavailable";
  }
}

export function DashboardView() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const rawConvs = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_CONVERSATIONS),
    () => null
  );
  const rawProfiles = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_PROFILES),
    () => null
  );
  const rawAi = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_AI_CONFIG),
    () => null
  );

  const conversations = useMemo<Conversation[]>(() => {
    if (!rawConvs) return [];
    try {
      const parsed = JSON.parse(rawConvs) as Conversation[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [rawConvs]);

  const savedProfiles = useMemo<SavedConnectionProfile[]>(() => {
    if (!rawProfiles) return [];
    try {
      const parsed = JSON.parse(rawProfiles) as SavedConnectionProfile[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [rawProfiles]);

  const aiConfig = useMemo<AiConfig>(() => {
    if (!rawAi) return DEFAULT_AI_CONFIG;
    try {
      const parsed = JSON.parse(rawAi) as AiConfig;
      return parsed?.provider ? parsed : DEFAULT_AI_CONFIG;
    } catch {
      return DEFAULT_AI_CONFIG;
    }
  }, [rawAi]);

  const [envAiStatus, setEnvAiStatus] = useState<EnvAiStatus>({
    openai: false,
    gemini: false,
    anthropic: false,
    ollama: false,
  });

  const [connectionLoading, setConnectionLoading] = useState(true);
  const [connection, setConnection] = useState<SanitizedConnection | null>(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  useEffect(() => {
    fetch("/api/connection")
      .then((r) => r.json())
      .then((data) => {
        if (data.connected && data.connection) {
          setConnection(data.connection);
          setSchema(data.schema ?? null);
          setConnectionError(null);
        } else {
          setConnection(null);
          setSchema(null);
          if (data.error) setConnectionError(data.error);
        }
      })
      .catch(() => {
        setConnection(null);
        setSchema(null);
      })
      .finally(() => setConnectionLoading(false));

    fetch("/api/ai/status")
      .then((r) => r.json())
      .then((data) => {
        if (data.envConfigured) setEnvAiStatus(data.envConfigured);
      })
      .catch(() => {});
  }, []);

  const summary = useMemo(
    () => computeDashboardSummary(conversations, 8),
    [conversations]
  );

  const hasQueryHistory = summary.totalQueries > 0;
  const isConnected = Boolean(connection);
  const activeDbName = schema?.database ?? connection?.database ?? null;

  const isAiReady = useMemo(() => {
    if (aiConfig.provider === "ollama") return true;
    if (aiConfig.apiKey?.trim()) return true;
    if (aiConfig.provider === "openai" && envAiStatus.openai) return true;
    if (aiConfig.provider === "gemini" && envAiStatus.gemini) return true;
    if (aiConfig.provider === "anthropic" && envAiStatus.anthropic) return true;
    return false;
  }, [aiConfig, envAiStatus]);

  const handleSaveProfile = (profile: SavedConnectionProfile) => {
    const next = [profile, ...savedProfiles.filter((p) => p.id !== profile.id)].slice(
      0,
      10
    );
    try {
      localStorage.setItem(STORAGE_PROFILES, JSON.stringify(next));
      notifyStorageChange();
    } catch {
      // ignore
    }
  };

  const handleDeleteProfile = (id: string) => {
    const next = savedProfiles.filter((p) => p.id !== id);
    try {
      localStorage.setItem(STORAGE_PROFILES, JSON.stringify(next));
      notifyStorageChange();
    } catch {
      // ignore
    }
  };

  const handleSaveAiConfig = (next: AiConfig) => {
    try {
      localStorage.setItem(STORAGE_AI_CONFIG, JSON.stringify(next));
      notifyStorageChange();
    } catch {
      // ignore
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Intro */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
            Dashboard
          </h2>
          <p className="mt-1 text-sm text-[#5A5A62] dark:text-[#A1A1AA]">
            Overview of your MySQL session, executed queries, and quick actions.
          </p>
        </div>

        <Link
          href="/workspace?new=1"
          className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>New Query</span>
        </Link>
      </div>

      {/* 1. Overview Cards */}
      <section aria-label="Overview statistics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Queries Executed */}
          <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6B6B73] dark:text-[#9A9AA6]">
                Total Queries Executed
              </span>
              <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F6]">
              {!hydrated
                ? "—"
                : hasQueryHistory
                ? summary.totalQueries.toLocaleString()
                : "—"}
            </div>
            <div className="text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              {!hydrated
                ? "Loading history…"
                : hasQueryHistory
                ? `Across ${summary.conversationCount} ${
                    summary.conversationCount === 1
                      ? "conversation"
                      : "conversations"
                  }`
                : "No queries executed yet"}
            </div>
          </div>

          {/* Successful Queries */}
          <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6B6B73] dark:text-[#9A9AA6]">
                Successful Queries
              </span>
              <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#34D399]" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F6]">
              {!hydrated
                ? "—"
                : hasQueryHistory
                ? summary.successfulQueries.toLocaleString()
                : "—"}
            </div>
            <div className="text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              {!hydrated
                ? "Loading history…"
                : hasQueryHistory
                ? `${Math.round(
                    (summary.successfulQueries / summary.totalQueries) * 100
                  )}% completion rate`
                : "No execution history"}
            </div>
          </div>

          {/* Failed Queries */}
          <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6B6B73] dark:text-[#9A9AA6]">
                Failed Queries
              </span>
              <XCircle className="w-4 h-4 text-[#DC2626] dark:text-[#F87171]" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F6]">
              {!hydrated
                ? "—"
                : hasQueryHistory
                ? summary.failedQueries.toLocaleString()
                : "—"}
            </div>
            <div className="text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              {!hydrated
                ? "Loading history…"
                : hasQueryHistory
                ? summary.failedQueries === 0
                  ? "No SQL errors recorded"
                  : "Queries with execution errors"
                : "No execution history"}
            </div>
          </div>

          {/* Database Connection Status */}
          <div className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6B6B73] dark:text-[#9A9AA6]">
                Database Connection
              </span>
              <Database className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  connectionLoading
                    ? "bg-[#D4D4D0] dark:bg-[#52525B]"
                    : isConnected
                    ? "bg-[#059669]"
                    : "bg-[#9CA3AF] dark:bg-[#52525B]"
                }`}
              />
              <span className="text-xl font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
                {connectionLoading
                  ? "Checking…"
                  : isConnected
                  ? "Connected"
                  : "Disconnected"}
              </span>
            </div>
            <div className="text-xs text-[#5A5A62] dark:text-[#A1A1AA] truncate">
              {connectionLoading
                ? "Checking MySQL session…"
                : isConnected
                ? activeDbName
                  ? `Active DB: ${activeDbName}`
                  : "No active database selected"
                : "Not connected to MySQL"}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Split: Recent Activity + Status & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 2. Recent Activity (Left 2 columns on desktop) */}
        <section
          aria-label="Recent query activity"
          className="lg:col-span-2 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
              <h3 className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Recent Activity
              </h3>
            </div>
            <Link
              href="/workspace"
              className="text-xs font-medium text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
            >
              Open Workspace
            </Link>
          </div>

          {!hydrated ? (
            <div className="p-6 space-y-3">
              <div className="h-14 rounded-lg bg-[#F8F8F7] dark:bg-[#18181C] animate-pulse" />
              <div className="h-14 rounded-lg bg-[#F8F8F7] dark:bg-[#18181C] animate-pulse" />
            </div>
          ) : summary.recentActivity.length === 0 ? (
            <div className="p-8 sm:p-10 text-center space-y-4">
              <div className="w-10 h-10 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex items-center justify-center mx-auto">
                <TerminalSquare className="w-5 h-5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h4 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  No query activity yet
                </h4>
                <p className="text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
                  Queries you run in Query Workspace will appear here with
                  their execution status, timestamps, and quick links back to
                  the conversation.
                </p>
              </div>
              <div>
                <Link
                  href="/workspace?new=1"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors"
                >
                  <span>Start your first query</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#EFEFED] dark:divide-[#27272E]">
              {summary.recentActivity.map((item) => (
                <Link
                  key={item.id}
                  href={`/workspace?chat=${encodeURIComponent(
                    item.conversationId
                  )}`}
                  className="block px-4 py-3 hover:bg-[#FAFAFA] dark:hover:bg-[#1A1A1F] transition-colors group"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                          item.success
                            ? "bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#059669] dark:text-[#34D399]"
                            : "bg-[#FEF2F2] dark:bg-[#450A0A]/50 text-[#DC2626] dark:text-[#FCA5A5]"
                        }`}
                      >
                        {item.success ? "Success" : "Failed"}
                      </span>
                      <span className="text-xs font-medium text-[#111113] dark:text-[#F4F4F6] truncate">
                        {item.userQuestion || item.conversationTitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] shrink-0">
                      <span>{formatActivityTime(item.timestamp)}</span>
                      <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-[#1D4ED8] dark:text-[#3B82F6]" />
                    </div>
                  </div>

                  <p className="mt-1.5 font-mono text-xs text-[#3F3F46] dark:text-[#D4D4D8] truncate">
                    {item.sql || "(Empty SQL)"}
                  </p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6]">
                    <span className="truncate max-w-[180px]">
                      Chat: {item.conversationTitle}
                    </span>
                    <span className="font-mono tabular-nums">
                      · {item.durationMs} ms
                    </span>
                    {typeof item.rowCount === "number" && (
                      <span className="tabular-nums">
                        · {item.rowCount}{" "}
                        {item.rowCount === 1 ? "row" : "rows"}
                      </span>
                    )}
                    {item.hasChart && (
                      <span className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA]">
                        · <BarChart3 className="w-3 h-3" /> Chart
                      </span>
                    )}
                    {item.hasInsights && (
                      <span className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA]">
                        · <Sparkles className="w-3 h-3" /> Insights
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Database Status + Quick Actions + Reports Empty/Ready State */}
        <div className="space-y-6">
          {/* 4. Database Status (Zero Credentials Exposed) */}
          <section
            aria-label="Database status"
            className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                <h3 className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  Database Status
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="text-xs font-medium text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
              >
                {isConnected ? "Manage" : "Connect"}
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#6B6B73] dark:text-[#9A9AA6]">
                  Connection
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    connectionLoading
                      ? "text-[#6B6B73] dark:text-[#9A9AA6]"
                      : isConnected
                      ? "text-[#059669] dark:text-[#34D399]"
                      : "text-[#5A5A62] dark:text-[#A1A1AA]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      connectionLoading
                        ? "bg-[#D4D4D0] dark:bg-[#52525B]"
                        : isConnected
                        ? "bg-[#059669]"
                        : "bg-[#9CA3AF] dark:bg-[#52525B]"
                    }`}
                  />
                  {connectionLoading
                    ? "Checking…"
                    : isConnected
                    ? "Connected"
                    : "Disconnected"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#6B6B73] dark:text-[#9A9AA6]">
                  Active Database
                </span>
                <span className="font-mono font-medium text-[#111113] dark:text-[#F4F4F6] truncate max-w-[160px]">
                  {isConnected
                    ? activeDbName || "None selected"
                    : "Unavailable"}
                </span>
              </div>

              {isConnected && activeDbName && schema && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#6B6B73] dark:text-[#9A9AA6]">
                    Tables Available
                  </span>
                  <span className="font-mono font-medium tabular-nums text-[#111113] dark:text-[#F4F4F6]">
                    {schema.tables.length}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#EFEFED] dark:border-[#27272E]">
                <span className="text-[#6B6B73] dark:text-[#9A9AA6] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" />
                  AI Model
                </span>
                <button
                  type="button"
                  onClick={() => setAiModalOpen(true)}
                  className="font-mono text-[11px] font-medium text-[#111113] dark:text-[#F4F4F6] hover:text-[#1D4ED8] dark:hover:text-[#3B82F6] truncate max-w-[160px]"
                  title="Configure AI model"
                >
                  {aiConfig.model} {isAiReady ? "" : "(Setup)"}
                </button>
              </div>

              {connectionError && !isConnected && (
                <div className="rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-2.5 py-2 text-[11px] text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>MySQL session needs reconnection.</span>
                </div>
              )}
            </div>
          </section>

          {/* 3. Quick Actions */}
          <section
            aria-label="Quick actions"
            className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
              <h3 className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Quick Actions
              </h3>
            </div>

            <div className="p-2.5 space-y-1.5">
              <Link
                href="/workspace?new=1"
                className="flex items-center justify-between rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] px-3 py-2.5 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <TerminalSquare className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                  Start a new query
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              </Link>

              <Link
                href="/manage-data"
                className="flex items-center justify-between rounded-lg border border-transparent hover:border-[#E5E5E3] dark:hover:border-[#27272E] hover:bg-[#F8F8F7] dark:hover:bg-[#18181C] px-3 py-2.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <FolderOpen className="w-4 h-4 text-[#6B6B73] dark:text-[#9A9AA6]" />
                  Open Manage Data
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              </Link>

              <Link
                href="/reports"
                className="flex items-center justify-between rounded-lg border border-transparent hover:border-[#E5E5E3] dark:hover:border-[#27272E] hover:bg-[#F8F8F7] dark:hover:bg-[#18181C] px-3 py-2.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-[#6B6B73] dark:text-[#9A9AA6]" />
                  View Reports
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              </Link>

              <Link
                href="/settings"
                className="flex items-center justify-between rounded-lg border border-transparent hover:border-[#E5E5E3] dark:hover:border-[#27272E] hover:bg-[#F8F8F7] dark:hover:bg-[#18181C] px-3 py-2.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-[#6B6B73] dark:text-[#9A9AA6]" />
                  Configure database &amp; AI settings
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
              </Link>
            </div>
          </section>

          {/* 5. Reports Empty / Ready State */}
          <section
            aria-label="Reports readiness"
            className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] p-4 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Query Reports
              </span>
              <FileText className="w-3.5 h-3.5 text-[#6B6B73] dark:text-[#9A9AA6]" />
            </div>
            {summary.reportReadyCount === 0 ? (
              <p className="text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
                No query reports available yet. Run a query in{" "}
                <Link
                  href="/workspace?new=1"
                  className="font-medium text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
                >
                  Query Workspace
                </Link>{" "}
                to download formatted PDF reports.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
                {summary.reportReadyCount} query{" "}
                {summary.reportReadyCount === 1 ? "result is" : "results are"}{" "}
                available in your workspace chats for PDF export.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Existing Modals (reused without duplicating logic) */}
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
          onSave={handleSaveAiConfig}
        />
      )}
    </div>
  );
}
