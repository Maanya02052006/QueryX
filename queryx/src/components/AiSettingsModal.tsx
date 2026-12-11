"use client";

import { Cpu, X } from "lucide-react";
import type { AiConfig, EnvAiStatus } from "@/types";
import { AiProviderForm } from "@/components/AiProviderForm";

interface AiSettingsModalProps {
  onClose: () => void;
  config: AiConfig;
  envStatus: EnvAiStatus;
  onSave: (next: AiConfig) => void;
}

export function AiSettingsModal({
  onClose,
  config,
  envStatus,
  onSave,
}: AiSettingsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 dark:bg-black/60 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex items-center justify-center">
              <Cpu className="w-4 h-4 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                AI Model Settings
              </h2>
              <p className="text-xs text-[#6B6B73] dark:text-[#9A9AA6]">
                Choose the model that translates English into MySQL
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

        <AiProviderForm
          config={config}
          envStatus={envStatus}
          onSave={(next) => {
            onSave(next);
            onClose();
          }}
          onCancel={onClose}
          className="px-5 py-4 space-y-4"
        />
      </div>
    </div>
  );
}
