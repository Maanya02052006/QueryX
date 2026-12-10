"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Server,
  Trash2,
  X,
} from "lucide-react";
import type {
  DatabaseSchema,
  MysqlConnectionInput,
  SanitizedConnection,
  SavedConnectionProfile,
} from "@/types";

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
  const [testSuccess, setTestSuccess] = useState<string | null>(null);

  const buildPayload = (): MysqlConnectionInput => ({
    host: host.trim() || "127.0.0.1",
    port: Number(port) || 3306,
    user: user.trim(),
    password,
    database: database.trim() || undefined,
    ssl,
  });

  const handleLoadProfile = (profile: SavedConnectionProfile) => {
    setProfileName(profile.name);
    setHost(profile.host);
    setPort(String(profile.port));
    setUser(profile.user);
    setPassword(profile.password ?? "");
    setDatabase(profile.database ?? "");
    setSsl(Boolean(profile.ssl));
    setRememberPassword(Boolean(profile.rememberPassword));
    setError(null);
    setTestSuccess(null);
  };

  const handleTest = async () => {
    setError(null);
    setTestSuccess(null);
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
      setTestSuccess(
        `Connected to MySQL ${data.version} · ${data.databases?.length ?? 0} user database(s) found.`
      );
    } catch {
      setError("Network error while testing connection.");
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTestSuccess(null);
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
        const label =
          profileName.trim() ||
          `${payload.user}@${payload.host}${
            payload.database ? `/${payload.database}` : ""
          }`;
        onSaveProfile({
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
        });
      }

      onConnected(data.connection, data.schema);
      onClose();
    } catch {
      setError("Network error while connecting.");
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await fetch("/api/connection", { method: "DELETE" });
    onDisconnected();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E5E3] bg-white shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E3]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] flex items-center justify-center">
              <Database className="w-4 h-4 text-[#111113]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111113]">
                Connect to MySQL
              </h2>
              <p className="text-xs text-[#6B6B73]">
                Local MySQL server or any remote MySQL host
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

        <form
          onSubmit={handleConnect}
          className="px-5 py-4 space-y-4 overflow-y-auto"
        >
          {savedProfiles.length > 0 && (
            <div>
              <div className="text-xs font-medium text-[#5A5A62] mb-1.5">
                Saved connections
              </div>
              <div className="flex flex-wrap gap-1.5">
                {savedProfiles.map((prof) => (
                  <div
                    key={prof.id}
                    className="inline-flex items-center rounded-lg border border-[#E5E5E3] bg-[#F8F8F7] text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadProfile(prof)}
                      className="px-2.5 py-1.5 font-medium text-[#111113] hover:bg-[#EFEFED] rounded-l-lg flex items-center gap-1.5"
                    >
                      <Server className="w-3 h-3 text-[#6B6B73]" />
                      {prof.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(prof.id)}
                      className="px-1.5 py-1.5 text-[#8E8E95] hover:text-[#DC2626] border-l border-[#E5E5E3] rounded-r-lg"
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
            <span className="text-xs font-medium text-[#5A5A62]">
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
              }}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Fill local defaults
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Host
              </label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="127.0.0.1 or db.example.com"
                required
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm text-[#111113] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Port
              </label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="3306"
                required
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm font-mono tabular-nums text-[#111113] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Username
              </label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="root"
                required
                autoComplete="username"
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm text-[#111113] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white pl-3 pr-9 text-sm text-[#111113] focus:outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E95] hover:text-[#111113]"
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
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Database name{" "}
                <span className="text-[#8E8E95] font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                placeholder="Leave blank to create/browse DBs"
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm text-[#111113] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F3F46] mb-1">
                Label{" "}
                <span className="text-[#8E8E95] font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="e.g. Local Dev"
                className="w-full h-9 rounded-lg border border-[#D4D4D0] bg-white px-3 text-sm text-[#111113] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
            <label className="inline-flex items-center gap-2 text-xs text-[#3F3F46] cursor-pointer">
              <input
                type="checkbox"
                checked={ssl}
                onChange={(e) => setSsl(e.target.checked)}
                className="rounded border-[#D4D4D0] accent-[#1D4ED8]"
              />
              Use SSL (recommended for cloud MySQL)
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#3F3F46] cursor-pointer">
              <input
                type="checkbox"
                checked={saveProfile}
                onChange={(e) => setSaveProfile(e.target.checked)}
                className="rounded border-[#D4D4D0] accent-[#1D4ED8]"
              />
              Save profile locally
            </label>
            {saveProfile && (
              <label className="inline-flex items-center gap-2 text-xs text-[#6B6B73] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberPassword}
                  onChange={(e) => setRememberPassword(e.target.checked)}
                  className="rounded border-[#D4D4D0] accent-[#1D4ED8]"
                />
                Remember password in browser
              </label>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {testSuccess && (
            <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" />
              <span>{testSuccess}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E5E3]">
            <div>
              {activeConnection && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  Disconnect
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || connecting || !user.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D4D0] bg-white px-3.5 py-2 text-xs font-medium text-[#111113] hover:bg-[#F8F8F7] disabled:opacity-50"
              >
                {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Test connection
              </button>
              <button
                type="submit"
                disabled={connecting || testing || !user.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111113] px-4 py-2 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-50"
              >
                {connecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Connect
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
