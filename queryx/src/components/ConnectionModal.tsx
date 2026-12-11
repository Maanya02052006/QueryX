"use client";

import { Database, X } from "lucide-react";
import type {
  DatabaseSchema,
  SanitizedConnection,
  SavedConnectionProfile,
} from "@/types";
import { DatabaseConnectionForm } from "@/components/DatabaseConnectionForm";

interface ConnectionModalProps {
  onClose: () => void;
  activeConnection: SanitizedConnection | null;
  savedProfiles: SavedConnectionProfile[];
  onSaveProfile: (profile: SavedConnectionProfile) => void;
  onDeleteProfile: (id: string) => void;
  onConnected: (
    connection: SanitizedConnection,
    schema: DatabaseSchema
  ) => void;
  onDisconnected: () => void;
}

export function ConnectionModal({
  onClose,
  activeConnection,
  savedProfiles,
  onSaveProfile,
  onDeleteProfile,
  onConnected,
  onDisconnected,
}: ConnectionModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 dark:bg-black/60 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E3] dark:border-[#27272E]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] flex items-center justify-center">
              <Database className="w-4 h-4 text-[#111113] dark:text-[#F4F4F6]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Connect to MySQL
              </h2>
              <p className="text-xs text-[#6B6B73] dark:text-[#9A9AA6]">
                Local MySQL server or any remote MySQL host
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

        <DatabaseConnectionForm
          activeConnection={activeConnection}
          savedProfiles={savedProfiles}
          onSaveProfile={onSaveProfile}
          onDeleteProfile={onDeleteProfile}
          onConnected={onConnected}
          onDisconnected={onDisconnected}
          onDone={onClose}
          className="px-5 py-4 space-y-4 overflow-y-auto"
        />
      </div>
    </div>
  );
}
