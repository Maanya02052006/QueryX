"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import type {
  AiConfig,
  DatabaseSchema,
  EnvAiStatus,
  SafetyMode,
  SanitizedConnection,
  SavedConnectionProfile,
} from "@/types";
import {
  STORAGE_AI_CONFIG,
  STORAGE_PROFILES,
  STORAGE_SAFETY_MODE,
} from "@/lib/dashboard-utils";
import { useTheme } from "@/components/ThemeProvider";
import { DatabaseConnectionForm } from "@/components/DatabaseConnectionForm";
import { AiProviderForm } from "@/components/AiProviderForm";

type SettingsTab = "database" | "ai" | "appearance" | "preferences";

const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "gemini",
  model: "gemini-2.5-flash",
};

const SAFETY_OPTIONS: Array<{
  id: SafetyMode;
  title: string;
  description: string;
}> = [
  {
    id: "balanced",
    title: "Balanced safety (Recommended)",
    description:
      "Reads, creates, inserts, and targeted updates run directly. Destructive operations (DROP, TRUNCATE, DELETE, or UPDATE without WHERE) require confirmation.",
  },
  {
    id: "confirm_all",
    title: "Confirm writes",
    description:
      "All write, schema, and DDL statements pause for 1-click confirmation. Read-only SELECT queries run automatically.",
  },
  {
    id: "auto_all",
    title: "Auto-run all",
    description:
      "Execute all generated SQL statements immediately without pausing for confirmation.",
  },
];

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

export function SettingsView() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("database");
  const { theme, setTheme } = useTheme();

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
  const rawSafety = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageItem(STORAGE_SAFETY_MODE),
    () => null
  );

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

  const safetyMode: SafetyMode =
    rawSafety === "confirm_all" || rawSafety === "auto_all"
      ? rawSafety
      : "balanced";

  const [connectionLoading, setConnectionLoading] = useState(true);
  const [connection, setConnection] = useState<SanitizedConnection | null>(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [envAiStatus, setEnvAiStatus] = useState<EnvAiStatus>({
    openai: false,
    gemini: false,
    anthropic: false,
    ollama: false,
  });
  const [safetySavedNotice, setSafetySavedNotice] = useState(false);

  useEffect(() => {
    fetch("/api/connection")
      .then((r) => r.json())
      .then((data) => {
        if (data.connected && data.connection) {
          setConnection(data.connection);
          setSchema(data.schema ?? null);
        } else {
          setConnection(null);
          setSchema(null);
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

  const handleSelectSafetyMode = (mode: SafetyMode) => {
    try {
      localStorage.setItem(STORAGE_SAFETY_MODE, mode);
      notifyStorageChange();
      setSafetySavedNotice(true);
    } catch {
      // ignore
    }
  };

  const activeDbName = schema?.database ?? connection?.database ?? null;

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: typeof Database;
  }> = [
    { id: "database", label: "Database", icon: Database },
    { id: "ai", label: "AI Provider", icon: Cpu },
    { id: "appearance", label: "Appearance", icon: Sun },
    { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
  ];

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
            Settings
          </h2>
          <p className="mt-1 text-sm text-[#5A5A62] dark:text-[#A1A1AA]">
            Manage your MySQL connection, AI provider, theme, and execution
            safety preferences.
          </p>
        </div>

        <Link
          href="/workspace"
          className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] px-3.5 py-2 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors"
        >
          <span>Open Query Workspace</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6]" />
        </Link>
      </div>

      {/* Section Tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setSafetySavedNotice(false);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                active
                  ? "bg-white dark:bg-[#1F1F24] text-[#111113] dark:text-[#F4F4F6] border border-[#E5E5E3] dark:border-[#363640] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] border border-transparent"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${
                  active
                    ? "text-[#1D4ED8] dark:text-[#3B82F6]"
                    : "text-[#6B6B73] dark:text-[#9A9AA6]"
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Database Settings */}
      {activeTab === "database" && (
        <section
          aria-label="Database settings"
          className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Database Settings
              </h3>
              <p className="mt-0.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
                Configure MySQL connection credentials, SSL, and saved
                profiles. Passwords are encrypted in your session cookie.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                connectionLoading
                  ? "border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] text-[#6B6B73] dark:text-[#9A9AA6]"
                  : connection
                  ? "border-[#A7F3D0] dark:border-[#065F46] bg-[#ECFDF5] dark:bg-[#064E3B]/40 text-[#059669] dark:text-[#34D399]"
                  : "border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] text-[#5A5A62] dark:text-[#A1A1AA]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connection ? "bg-[#059669]" : "bg-[#9CA3AF] dark:bg-[#52525B]"
                }`}
              />
              {connectionLoading
                ? "Checking…"
                : connection
                ? activeDbName
                  ? `Connected · ${activeDbName}`
                  : "Connected"
                : "Disconnected"}
            </span>
          </div>

          <div className="p-5">
            <DatabaseConnectionForm
              key={connectionLoading ? "db-loading" : "db-ready"}
              activeConnection={connection}
              savedProfiles={savedProfiles}
              onSaveProfile={handleSaveProfile}
              onDeleteProfile={handleDeleteProfile}
              onConnected={(conn, nextSchema) => {
                setConnection(conn);
                setSchema(nextSchema);
              }}
              onDisconnected={() => {
                setConnection(null);
                setSchema(null);
              }}
              allowStandaloneSave
            />
          </div>
        </section>
      )}

      {/* 2. AI Provider Settings */}
      {activeTab === "ai" && (
        <section
          aria-label="AI provider settings"
          className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                AI Provider Settings
              </h3>
              <p className="mt-0.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
                Choose your AI provider, model, and API key or local endpoint.
                Changes apply immediately in Query Workspace.
              </p>
            </div>
            <span className="rounded-md border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] px-2.5 py-1 text-[11px] font-mono text-[#5A5A62] dark:text-[#D4D4D8]">
              {aiConfig.provider} · {aiConfig.model}
            </span>
          </div>

          <div className="p-5">
            <AiProviderForm
              config={aiConfig}
              envStatus={envAiStatus}
              onSave={handleSaveAiConfig}
            />
          </div>
        </section>
      )}

      {/* 3. Appearance */}
      {activeTab === "appearance" && (
        <section
          aria-label="Appearance settings"
          className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              Appearance
            </h3>
            <p className="mt-0.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              Switch between Light Mode and Dark Mode. Your theme preference
              persists across pages and browser reloads.
            </p>
          </div>

          <div className="p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors ${
                  theme === "light"
                    ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#111113] dark:bg-[#1D4ED8]/15 dark:text-[#F4F4F6]"
                    : "border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-[#5A5A62] dark:text-[#A1A1AA] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
                }`}
              >
                <Sun className="w-4 h-4 text-[#D97706] shrink-0" />
                <div>
                  <div className="text-xs font-semibold">Light Mode</div>
                  <div className="text-[11px] opacity-80">
                    Clean white &amp; neutral surfaces
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors ${
                  theme === "dark"
                    ? "border-[#3B82F6] bg-[#EFF6FF] text-[#111113] dark:bg-[#3B82F6]/15 dark:text-[#F4F4F6]"
                    : "border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-[#5A5A62] dark:text-[#A1A1AA] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
                }`}
              >
                <Moon className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
                <div>
                  <div className="text-xs font-semibold">Dark Mode</div>
                  <div className="text-[11px] opacity-80">
                    Dark charcoal neutral surfaces
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4. Application Preferences */}
      {activeTab === "preferences" && (
        <section
          aria-label="Application preferences"
          className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C]">
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              Application Preferences
            </h3>
            <p className="mt-0.5 text-xs text-[#5A5A62] dark:text-[#A1A1AA]">
              Configure SQL execution safety behavior shared with Query
              Workspace.
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                <span>SQL Execution Safety Mode</span>
              </div>

              <div className="space-y-2">
                {SAFETY_OPTIONS.map((opt) => {
                  const selected = safetyMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectSafetyMode(opt.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        selected
                          ? "border-[#1D4ED8] dark:border-[#3B82F6] bg-[#EFF6FF]/60 dark:bg-[#1D4ED8]/15"
                          : "border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          {opt.title}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6] shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {safetySavedNotice && (
              <div className="rounded-lg border border-[#A7F3D0] dark:border-[#065F46] bg-[#ECFDF5] dark:bg-[#064E3B]/40 px-3 py-2 text-xs text-[#065F46] dark:text-[#6EE7B7] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
                <span>
                  Safety preference saved. Active in Query Workspace.
                </span>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
