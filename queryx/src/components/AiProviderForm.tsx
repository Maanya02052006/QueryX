"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import type { AiConfig, AiProviderId, EnvAiStatus } from "@/types";

export const AI_PROVIDERS: Array<{
  id: AiProviderId;
  label: string;
  defaultModel: string;
  suggestions: string[];
  needsKey: boolean;
  defaultBaseUrl?: string;
}> = [
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    suggestions: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    needsKey: true,
  },
  {
    id: "gemini",
    label: "Gemini",
    defaultModel: "gemini-2.5-flash",
    suggestions: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    needsKey: true,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-sonnet-4-20250514",
    suggestions: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
    needsKey: true,
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    defaultModel: "qwen2.5-coder:7b",
    suggestions: ["qwen2.5-coder:7b", "llama3.1:8b", "mistral"],
    needsKey: false,
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
  },
  {
    id: "custom",
    label: "Custom OpenAI",
    defaultModel: "deepseek-chat",
    suggestions: ["deepseek-chat", "llama-3.3-70b-versatile"],
    needsKey: true,
    defaultBaseUrl: "https://api.groq.com/openai/v1",
  },
];

export interface AiProviderFormProps {
  config: AiConfig;
  envStatus: EnvAiStatus;
  onSave: (next: AiConfig) => void;
  onCancel?: () => void;
  className?: string;
}

export function AiProviderForm({
  config,
  envStatus,
  onSave,
  onCancel,
  className = "space-y-4",
}: AiProviderFormProps) {
  const [provider, setProvider] = useState<AiProviderId>(config.provider);
  const [model, setModel] = useState(config.model);
  const [apiKey, setApiKey] = useState(config.apiKey ?? "");
  const [baseUrl, setBaseUrl] = useState(config.baseUrl ?? "");
  const [showKey, setShowKey] = useState(false);

  const [validating, setValidating] = useState(false);
  const [validationStatus, setValidationStatus] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const meta = AI_PROVIDERS.find((p) => p.id === provider) ?? AI_PROVIDERS[0];
  const hasEnvKey =
    (provider === "openai" && envStatus.openai) ||
    (provider === "gemini" && envStatus.gemini) ||
    (provider === "anthropic" && envStatus.anthropic);

  const buildConfig = (): AiConfig => ({
    provider,
    model: model.trim() || meta.defaultModel,
    apiKey: apiKey.trim() || undefined,
    baseUrl: baseUrl.trim() || undefined,
  });

  const handleSelectProvider = (nextId: AiProviderId) => {
    const nextMeta = AI_PROVIDERS.find((p) => p.id === nextId) ?? AI_PROVIDERS[0];
    setProvider(nextId);
    setModel(nextMeta.defaultModel);
    setBaseUrl(nextMeta.defaultBaseUrl ?? "");
    setValidationStatus(null);
    setSavedNotice(false);
  };

  const handleValidate = async () => {
    setValidating(true);
    setValidationStatus(null);
    setSavedNotice(false);
    try {
      const res = await fetch("/api/ai/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: buildConfig() }),
      });
      const data = (await res.json()) as { valid?: boolean; message?: string };
      setValidationStatus({
        valid: Boolean(data.valid),
        message: data.message || "Validation completed.",
      });
    } catch {
      setValidationStatus({
        valid: false,
        message: "Network error while validating AI configuration.",
      });
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(buildConfig());
    setSavedNotice(true);
  };

  return (
    <form onSubmit={handleSubmit} className={className}>
      <div>
        <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1.5">
          Provider
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {AI_PROVIDERS.map((p) => {
            const active = p.id === provider;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectProvider(p.id)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors ${
                  active
                    ? "border-[#1D4ED8] dark:border-[#3B82F6] bg-[#1D4ED8] dark:bg-[#3B82F6] text-white"
                    : "border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
          Model
        </label>
        <input
          type="text"
          value={model}
          onChange={(e) => {
            setModel(e.target.value);
            setSavedNotice(false);
          }}
          placeholder={meta.defaultModel}
          className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {meta.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setModel(s);
                setSavedNotice(false);
              }}
              className={`rounded-md px-2 py-0.5 text-[11px] font-mono border transition-colors ${
                model === s
                  ? "border-[#1D4ED8] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#1D4ED8]/20 text-[#1D4ED8] dark:text-[#60A5FA]"
                  : "border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-[#5A5A62] dark:text-[#A1A1AA] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {meta.needsKey && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8]">
              API Key
            </label>
            {hasEnvKey && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
                <CheckCircle2 className="w-3 h-3" />
                Detected in .env.local
              </span>
            )}
          </div>
          <div className="relative">
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setSavedNotice(false);
              }}
              placeholder={
                hasEnvKey
                  ? "Optional — leave blank to use .env.local key"
                  : "Paste your API key (saved in browser localStorage)"
              }
              autoComplete="off"
              className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] pl-3 pr-9 text-sm font-mono text-[#111113] dark:text-[#F4F4F6] placeholder:font-sans placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E95] dark:text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6]"
              aria-label="Toggle API key visibility"
            >
              {showKey ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}

      {(provider === "ollama" || provider === "custom") && (
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Base URL
          </label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setSavedNotice(false);
            }}
            placeholder={meta.defaultBaseUrl}
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
          {provider === "ollama" && (
            <p className="mt-1 text-[11px] text-[#6B6B73] dark:text-[#9A9AA6]">
              Runs completely locally with no API key. Make sure Ollama is
              running (<code className="font-mono">ollama serve</code>).
            </p>
          )}
        </div>
      )}

      {validationStatus && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2 ${
            validationStatus.valid
              ? "border-[#A7F3D0] dark:border-[#065F46] bg-[#ECFDF5] dark:bg-[#064E3B]/40 text-[#065F46] dark:text-[#6EE7B7]"
              : "border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 text-[#991B1B] dark:text-[#FCA5A5]"
          }`}
        >
          {validationStatus.valid ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#DC2626] dark:text-[#F87171]" />
          )}
          <span>{validationStatus.message}</span>
        </div>
      )}

      {savedNotice && (
        <div className="rounded-lg border border-[#A7F3D0] dark:border-[#065F46] bg-[#ECFDF5] dark:bg-[#064E3B]/40 px-3 py-2 text-xs text-[#065F46] dark:text-[#6EE7B7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
          <span>AI settings saved. Active in Query Workspace.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E5E3] dark:border-[#27272E]">
        <button
          type="button"
          onClick={handleValidate}
          disabled={validating}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 py-2 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] disabled:opacity-50"
        >
          {validating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#3B82F6]" />
          )}
          <span>Validate configuration</span>
        </button>

        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3.5 py-2 text-xs font-medium text-[#5A5A62] dark:text-[#D4D4D8] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24]"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB]"
          >
            Save settings
          </button>
        </div>
      </div>
    </form>
  );
}
