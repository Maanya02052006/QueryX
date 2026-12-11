"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Save,
  Server,
  Trash2,
} from "lucide-react";
import type {
  DatabaseSchema,
  MysqlConnectionInput,
  SanitizedConnection,
  SavedConnectionProfile,
} from "@/types";

export interface DatabaseConnectionFormProps {
  activeConnection: SanitizedConnection | null;
  savedProfiles: SavedConnectionProfile[];
  onSaveProfile: (profile: SavedConnectionProfile) => void;
  onDeleteProfile: (id: string) => void;
  onConnected: (
    connection: SanitizedConnection,
    schema: DatabaseSchema
  ) => void;
  onDisconnected: () => void;
  onDone?: () => void;
  allowStandaloneSave?: boolean;
  className?: string;
}

export function DatabaseConnectionForm({
  activeConnection,
  savedProfiles,
  onSaveProfile,
  onDeleteProfile,
  onConnected,
  onDisconnected,
  onDone,
  allowStandaloneSave = false,
  className = "space-y-4",
}: DatabaseConnectionFormProps) {
  const [profileName, setProfileName] = useState("");
  const [host, setHost] = useState(activeConnection?.host ?? "127.0.0.1");
  const [port, setPort] = useState(String(activeConnection?.port ?? 3306));
  const [user, setUser] = useState(activeConnection?.user ?? "root");
  const [password, setPassword] = useState("");
  const [database, setDatabase] = useState(activeConnection?.database ?? "");
  const [ssl, setSsl] = useState(Boolean(activeConnection?.ssl));
  const [showPassword, setShowPassword] = useState(false);
  const [saveProfile, setSaveProfile] = useState(true);
  const [rememberPassword, setRememberPassword] = useState(false);

  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const buildPayload = (): MysqlConnectionInput => ({
    host: host.trim() || "127.0.0.1",
    port: Number(port) || 3306,
    user: user.trim(),
    password,
    database: database.trim() || undefined,
    ssl,
  });

  const buildProfile = (payload: MysqlConnectionInput): SavedConnectionProfile => {
    const label =
      profileName.trim() ||
      `${payload.user}@${payload.host}${
        payload.database ? `/${payload.database}` : ""
      }`;
    return {
      id: `${payload.user}@${payload.host}:${payload.port}/${
        payload.database ?? ""
      }`,
      name: label,
      host: payload.host,
      port: payload.port,
      user: payload.user,
      password: rememberPassword ? payload.password : undefined,
      database: payload.database,
      ssl: payload.ssl,
      rememberPassword,
      lastUsedAt: Date.now(),
    };
  };

  const handleLoadProfile = (profile: SavedConnectionProfile) => {
    setProfileName(profile.name);
    setHost(profile.host);
    setPort(String(profile.port));
    setUser(profile.user);
    setPassword(profile.password ?? "");
    setDatabase(profile.database ?? "");
    setSsl(Boolean(profile.ssl));
    setRememberPassword(Boolean(profile.rememberPassword));
    setShowPassword(false);
    setError(null);
    setStatusMessage(null);
  };

  const handleTest = async () => {
    setError(null);
    setStatusMessage(null);
    setTesting(true);
    try {
      const res = await fetch("/api/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(), testOnly: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Connection test failed.");
        return;
      }
      setStatusMessage(
        `Connected to MySQL ${data.version} · ${data.databases?.length ?? 0} user database(s) found.`
      );
    } catch {
      setError("Network error while testing connection.");
    } finally {
      setTesting(false);
    }
  };

  const handleSaveOnly = () => {
    const payload = buildPayload();
    if (!payload.user) {
      setError("MySQL username is required to save a profile.");
      return;
    }
    setError(null);
    onSaveProfile(buildProfile(payload));
    setStatusMessage("Connection profile saved locally.");
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setConnecting(true);
    try {
      const payload = buildPayload();
      const res = await fetch("/api/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not connect to MySQL.");
        return;
      }

      if (saveProfile) {
        onSaveProfile(buildProfile(payload));
      }

      onConnected(data.connection, data.schema);
      setStatusMessage("Connected to MySQL.");
      onDone?.();
    } catch {
      setError("Network error while connecting.");
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await fetch("/api/connection", { method: "DELETE" });
    onDisconnected();
    setStatusMessage("Disconnected from MySQL.");
    onDone?.();
  };

  return (
    <form onSubmit={handleConnect} className={className}>
      {savedProfiles.length > 0 && (
        <div>
          <div className="text-xs font-medium text-[#5A5A62] dark:text-[#A1A1AA] mb-1.5">
            Saved connections
          </div>
          <div className="flex flex-wrap gap-1.5">
            {savedProfiles.map((prof) => (
              <div
                key={prof.id}
                className="inline-flex items-center rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#18181C] text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleLoadProfile(prof)}
                  className="px-2.5 py-1.5 font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] rounded-l-lg flex items-center gap-1.5"
                >
                  <Server className="w-3 h-3 text-[#6B6B73] dark:text-[#9A9AA6]" />
                  {prof.name}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProfile(prof.id)}
                  className="px-1.5 py-1.5 text-[#8E8E95] dark:text-[#71717A] hover:text-[#DC2626] dark:hover:text-[#F87171] border-l border-[#E5E5E3] dark:border-[#27272E] rounded-r-lg"
                  title="Remove saved connection"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#5A5A62] dark:text-[#A1A1AA]">
          Connection details
        </span>
        <button
          type="button"
          onClick={() => {
            setHost("127.0.0.1");
            setPort("3306");
            setUser("root");
            setDatabase("");
            setSsl(false);
            setError(null);
            setStatusMessage(null);
          }}
          className="text-xs font-medium text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
        >
          Fill local defaults
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Host
          </label>
          <input
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="127.0.0.1 or db.example.com"
            required
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Port
          </label>
          <input
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            placeholder="3306"
            required
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Username
          </label>
          <input
            type="text"
            value={user}
            onChange={(e) => setUser(e.target.value)}
            placeholder="root"
            required
            autoComplete="username"
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] pl-3 pr-9 text-sm text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E95] dark:text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6]"
              aria-label="Toggle password visibility"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Database name{" "}
            <span className="text-[#8E8E95] dark:text-[#71717A] font-normal">
              (optional)
            </span>
          </label>
          <input
            type="text"
            value={database}
            onChange={(e) => setDatabase(e.target.value)}
            placeholder="Leave blank to create/browse DBs"
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] mb-1">
            Label{" "}
            <span className="text-[#8E8E95] dark:text-[#71717A] font-normal">
              (optional)
            </span>
          </label>
          <input
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder="e.g. Local Dev"
            className="w-full h-9 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3 text-sm text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
        <label className="inline-flex items-center gap-2 text-xs text-[#3F3F46] dark:text-[#D4D4D8] cursor-pointer">
          <input
            type="checkbox"
            checked={ssl}
            onChange={(e) => setSsl(e.target.checked)}
            className="rounded border-[#D4D4D0] dark:border-[#363640] accent-[#1D4ED8] dark:accent-[#3B82F6]"
          />
          Use SSL (recommended for cloud MySQL)
        </label>
        <label className="inline-flex items-center gap-2 text-xs text-[#3F3F46] dark:text-[#D4D4D8] cursor-pointer">
          <input
            type="checkbox"
            checked={saveProfile}
            onChange={(e) => setSaveProfile(e.target.checked)}
            className="rounded border-[#D4D4D0] dark:border-[#363640] accent-[#1D4ED8] dark:accent-[#3B82F6]"
          />
          Save profile locally
        </label>
        {saveProfile && (
          <label className="inline-flex items-center gap-2 text-xs text-[#6B6B73] dark:text-[#9A9AA6] cursor-pointer">
            <input
              type="checkbox"
              checked={rememberPassword}
              onChange={(e) => setRememberPassword(e.target.checked)}
              className="rounded border-[#D4D4D0] dark:border-[#363640] accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
            Remember password in browser
          </label>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-[#A7F3D0] dark:border-[#065F46] bg-[#ECFDF5] dark:bg-[#064E3B]/40 px-3 py-2 text-xs text-[#065F46] dark:text-[#6EE7B7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E5E3] dark:border-[#27272E]">
        <div>
          {activeConnection && (
            <button
              type="button"
              onClick={handleDisconnect}
              className="rounded-lg px-3 py-2 text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/40"
            >
              Disconnect
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowStandaloneSave && (
            <button
              type="button"
              onClick={handleSaveOnly}
              disabled={testing || connecting || !user.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3.5 py-2 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              Save profile
            </button>
          )}
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || connecting || !user.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D4D0] dark:border-[#363640] bg-white dark:bg-[#18181C] px-3.5 py-2 text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] disabled:opacity-50"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Test connection
          </button>
          <button
            type="submit"
            disabled={connecting || testing || !user.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#2563EB] disabled:opacity-50"
          >
            {connecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Connect
          </button>
        </div>
      </div>
    </form>
  );
}
