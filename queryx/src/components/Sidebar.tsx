"use client";

import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Eye,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
} from "lucide-react";
import type {
  AiConfig,
  Conversation,
  DatabaseSchema,
  SanitizedConnection,
} from "@/types";

interface SidebarProps {
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  connection: SanitizedConnection | null;
  schema: DatabaseSchema | null;
  aiConfig: AiConfig;
  conversations: Conversation[];
  activeConversationId: string;
  switchingDb: boolean;
  refreshingSchema: boolean;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenConnect: () => void;
  onOpenAiSettings: () => void;
  onOpenGuide: () => void;
  onSwitchDatabase: (db: string) => void;
  onRefreshSchema: () => void;
  onPreviewTable: (table: string) => void;
}

export function Sidebar({
  desktopOpen,
  mobileOpen,
  onCloseMobile,
  connection,
  schema,
  aiConfig,
  conversations,
  activeConversationId,
  switchingDb,
  refreshingSchema,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenConnect,
  onOpenAiSettings,
  onOpenGuide,
  onSwitchDatabase,
  onRefreshSchema,
  onPreviewTable,
}: SidebarProps) {
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>(
    {}
  );
  const [tableFilter, setTableFilter] = useState("");

  const toggleTable = (name: string) => {
    setExpandedTables((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const tables = schema?.tables ?? [];
  const filteredTables = tableFilter.trim()
    ? tables.filter((t) =>
        t.name.toLowerCase().includes(tableFilter.trim().toLowerCase())
      )
    : tables;

  const sidebarContent = (
    <aside className="w-[280px] shrink-0 h-full bg-[#F8F8F7] border-r border-[#E5E5E3] flex flex-col select-none">
      {/* Brand + New chat */}
      <div className="px-3.5 py-3 border-b border-[#E5E5E3] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-[#111113] text-white flex items-center justify-center font-mono text-[11px] font-bold tracking-tight">
            QX
          </div>
          <span className="font-semibold text-[15px] tracking-tight text-[#111113]">
            QueryX
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111113] hover:bg-[#F1F1EF] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New chat
        </button>
      </div>

      {/* Connection & Database Switcher */}
      <div className="px-3 py-3 border-b border-[#E5E5E3] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E95]">
            MySQL Connection
          </span>
          <button
            type="button"
            onClick={onOpenConnect}
            className="text-xs font-medium text-[#1D4ED8] hover:underline"
          >
            {connection ? "Manage" : "Connect"}
          </button>
        </div>

        {connection ? (
          <div className="rounded-xl border border-[#E5E5E3] bg-white p-2.5 space-y-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#059669] shrink-0" />
              <span className="text-xs font-medium text-[#111113] truncate font-mono">
                {connection.user}@{connection.host}:{connection.port}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={schema?.database ?? ""}
                disabled={switchingDb}
                onChange={(e) => onSwitchDatabase(e.target.value)}
                aria-label="Active database"
                className="flex-1 min-w-0 h-8 rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] px-2 text-xs font-medium text-[#111113] focus:outline-none focus:border-[#1D4ED8] disabled:opacity-60"
              >
                <option value="">No database selected</option>
                {(schema?.databases ?? []).map((db) => (
                  <option key={db} value={db}>
                    {db}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onRefreshSchema}
                disabled={refreshingSchema}
                title="Refresh databases & schema"
                className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-[#E5E5E3] bg-white text-[#5A5A62] hover:text-[#111113] hover:bg-[#F3F3F1] disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    refreshingSchema ? "animate-spin" : ""
                  }`}
                />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenConnect}
            className="w-full rounded-xl border border-dashed border-[#D4D4D0] bg-white hover:bg-[#F3F3F1] px-3 py-2.5 text-left transition-colors flex items-center gap-2.5"
          >
            <Database className="w-4 h-4 text-[#6B6B73]" />
            <div>
              <div className="text-xs font-medium text-[#111113]">
                Connect MySQL server
              </div>
              <div className="text-[11px] text-[#8E8E95]">
                Localhost or remote host
              </div>
            </div>
          </button>
        )}
      </div>

      {/* Scrollable middle: Schema Explorer + Chats */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {/* Schema Explorer */}
        {connection && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E95]">
                Tables {tables.length > 0 ? `(${tables.length})` : ""}
              </span>
            </div>

            {!schema?.database ? (
              <p className="text-xs text-[#8E8E95] px-1">
                Select a database above or ask the chat to create one.
              </p>
            ) : tables.length === 0 ? (
              <p className="text-xs text-[#8E8E95] px-1">
                No tables in{" "}
                <span className="font-mono text-[#5A5A62]">
                  {schema.database}
                </span>{" "}
                yet.
              </p>
            ) : (
              <div className="space-y-1">
                {tables.length > 6 && (
                  <input
                    type="text"
                    value={tableFilter}
                    onChange={(e) => setTableFilter(e.target.value)}
                    placeholder="Filter tables..."
                    className="w-full h-7 mb-1.5 rounded-lg border border-[#E5E5E3] bg-white px-2.5 text-xs text-[#111113] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
                  />
                )}

                {filteredTables.map((table) => {
                  const expanded = Boolean(expandedTables[table.name]);
                  const fkCols = new Set(table.foreignKeys.map((f) => f.column));
                  return (
                    <div
                      key={table.name}
                      className="rounded-lg overflow-hidden"
                    >
                      <div className="group flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-[#EFEFED] transition-colors">
                        <button
                          type="button"
                          onClick={() => toggleTable(table.name)}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                        >
                          {expanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-[#8E8E95] shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-[#8E8E95] shrink-0" />
                          )}
                          <Table2 className="w-3.5 h-3.5 text-[#5A5A62] shrink-0" />
                          <span className="text-xs font-medium text-[#111113] truncate font-mono">
                            {table.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onPreviewTable(table.name);
                            onCloseMobile();
                          }}
                          title={`Preview rows in ${table.name}`}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#6B6B73] hover:text-[#111113] hover:bg-white transition-opacity"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {expanded && (
                        <div className="ml-5 pl-2.5 border-l border-[#E5E5E3] py-1 space-y-1">
                          {table.columns.map((col) => (
                            <div
                              key={col.name}
                              className="flex items-center justify-between gap-2 text-[11px] pr-1.5"
                            >
                              <div className="flex items-center gap-1 min-w-0">
                                {col.key === "PRI" && (
                                  <KeyRound className="w-2.5 h-2.5 text-[#B45309] shrink-0" />
                                )}
                                <span className="font-mono text-[#3F3F46] truncate">
                                  {col.name}
                                </span>
                                {fkCols.has(col.name) && (
                                  <span className="text-[10px] font-mono text-[#1D4ED8]">
                                    FK
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[10px] text-[#8E8E95] shrink-0">
                                {col.type}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Chat History */}
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E95] mb-1.5">
            Chats
          </div>
          <div className="space-y-0.5">
            {conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors ${
                    active
                      ? "bg-white border border-[#E5E5E3] text-[#111113]"
                      : "text-[#5A5A62] hover:bg-[#EFEFED] border border-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onCloseMobile();
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#8E8E95]" />
                    <span className="text-xs font-medium truncate">
                      {conv.title || "New chat"}
                    </span>
                  </button>
                  {conversations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      title="Delete chat"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#8E8E95] hover:text-[#DC2626] transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Utilities */}
      <div className="p-2.5 border-t border-[#E5E5E3] space-y-1">
        <button
          type="button"
          onClick={onOpenAiSettings}
          className="w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-[#3F3F46] hover:bg-[#EFEFED] transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Cpu className="w-3.5 h-3.5 text-[#6B6B73] shrink-0" />
            <span className="truncate">AI Model</span>
          </span>
          <span className="font-mono text-[11px] text-[#8E8E95] truncate max-w-[125px]">
            {aiConfig.model}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenGuide}
          className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#3F3F46] hover:bg-[#EFEFED] transition-colors"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#6B6B73]" />
          <span>Quick Start Guide</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      {desktopOpen && (
        <div className="hidden md:block h-full">{sidebarContent}</div>
      )}

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/25"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        </div>
      )}
    </>
  );
}
