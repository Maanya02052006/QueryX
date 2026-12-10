"use client";

import { useState } from "react";
import { CheckCircle2, Cpu, Eye, EyeOff, X } from "lucide-react";
import type { AiConfig, AiProviderId, EnvAiStatus } from "@/types";

interface AiSettingsModalProps {
  onClose: () => void;
  config: AiConfig;
  envStatus: EnvAiStatus;
  onSave: (next: AiConfig) => void;
}

const PROVIDERS: Array<{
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

export function AiSettingsModal({
  onClose,
  config,
  envStatus,
  onSave,
}: AiSettingsModalProps) {
  const [provider, setProvider] = useState<AiProviderId>(config.provider);
  const [model, setModel] = useState(config.model);
  const [apiKey, setApiKey] = useState(config.apiKey ?? "");
  const [baseUrl, setBaseUrl] = useState(config.baseUrl ?? "");
  const [showKey, setShowKey] = useState(false);

  const meta = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];
  const hasEnvKey =
    (provider === "openai" && envStatus.openai) ||
    (provider === "gemini" && envStatus.gemini) ||
    (provider === "anthropic" && envStatus.anthropic);

  const handleSelectProvider = (nextId: AiProviderId) => {
    const nextMeta = PROVIDERS.find((p) => p.id === nextId) ?? PROVIDERS[0];
    setProvider(nextId);
    setModel(nextMeta.defaultModel);
    setBaseUrl(nextMeta.defaultBaseUrl ?? "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      provider,
      model: model.trim() || meta.defaultModel,
      apiKey: apiKey.trim() || undefined,
      baseUrl: baseUrl.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E5E3] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E3]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] flex items-center justify-center">
              <Cpu className="w-4 h-4 text-[#111113]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111113]">
                AI Model Settings
              </h2>
              <p className="text-xs text-[#6B6B73]">
                Choose the model that translates English into MySQL
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6B6B73] hover:text-[#111113] hover:bg-[#F3F3F1]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3F3F46] mb-1.5">
              Provider
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {PROVIDERS.map((p) => {
                const active = p.id === provider;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProvider(p.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors ${
                      active
                        ? "border-[#111113] bg-[#111113] text-white"
                        : "border-[#E5E5E3] bg-[#F8F8F7] text-[#3F3F46] hover:bg-[#EFEFED]"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3F3F46] mb-1">
              Model
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={meta.defaultModel}
              className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm font-mono text-[#111113] focus:outline-none focus:border-[#1D4ED8]"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {meta.suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setModel(s)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-mono border transition-colors ${
                    model === s
                      ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                      : "border-[#E5E5E3] bg-[#F8F8F7] text-[#5A5A62] hover:bg-[#EFEFED]"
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
                <label className="text-xs font-medium text-[#3F3F46]">
                  API Key
                </label>
                {hasEnvKey && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669]">
                    <CheckCircle2 className="w-3 h-3" />
                    Detected in .env.local
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    hasEnvKey
                      ? "Optional — leave blank to use .env.local key"
                      : "Paste your API key (saved in browser localStorage)"
                  }
                  className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white pl-3 pr-9 text-sm font-mono text-[#111113] placeholder:font-sans placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E95] hover:text-[#111113]"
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
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Base URL
              </label>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={meta.defaultBaseUrl}
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm font-mono text-[#111113] focus:outline-none focus:border-[#1D4ED8]"
              />
              {provider === "ollama" && (
                <p className="mt-1 text-[11px] text-[#6B6B73]">
                  Runs completely locally with no API key. Make sure Ollama is
                  running (<code className="font-mono">ollama serve</code>).
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E5E3]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E5E5E3] bg-white px-3.5 py-2 text-xs font-medium text-[#5A5A62] hover:bg-[#F8F8F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#111113] px-4 py-2 text-xs font-medium text-white hover:bg-[#27272A]"
            >
              Save settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
