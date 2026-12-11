"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Edit3,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import type {
  ColumnSchema,
  DatabaseSchema,
  SanitizedConnection,
  SavedConnectionProfile,
  TableSchema,
} from "@/types";
import { STORAGE_PROFILES } from "@/lib/dashboard-utils";
import {
  getColumnInputKind,
  getPrimaryKeyColumns,
  isAutoIncrementColumn,
  isFieldRequiredOnInsert,
  isFieldRequiredOnUpdate,
  isGeneratedColumn,
  parseEnumOptions,
} from "@/lib/data-management-utils";
import { ConnectionModal } from "@/components/ConnectionModal";

interface BrowseResponse {
  ok: boolean;
  error?: string;
  table?: TableSchema;
  columns?: string[];
  rows?: Record<string, unknown>[];
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
}

const emptySubscribe = () => () => {};

function subscribeProfiles(listener: () => void) {
  const onChange = () => listener();
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onChange);
    window.addEventListener("queryx_profiles_change", onChange);
  }
  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("queryx_profiles_change", onChange);
    }
  };
}

function readProfilesSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_PROFILES);
  } catch {
    return null;
  }
}

function formatCellDisplay(value: unknown): {
  text: string;
  isNull: boolean;
} {
  if (value === null || value === undefined) {
    return { text: "NULL", isNull: true };
  }
  if (typeof value === "object") {
    try {
      return { text: JSON.stringify(value), isNull: false };
    } catch {
      return { text: String(value), isNull: false };
    }
  }
  return { text: String(value), isNull: false };
}

function toEditableInputValue(col: ColumnSchema, raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const kind = getColumnInputKind(col);
  if (kind === "boolean") {
    if (raw === true || raw === 1 || raw === "1") return "1";
    if (raw === false || raw === 0 || raw === "0") return "0";
    return String(raw);
  }
  if (kind === "json" && typeof raw === "object") {
    try {
      return JSON.stringify(raw, null, 2);
    } catch {
      return String(raw);
    }
  }
  if (kind === "date") {
    const s = String(raw);
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : s;
  }
  return String(raw);
}

function extractPrimaryKeyRecord(
  table: TableSchema,
  row: Record<string, unknown>
): Record<string, unknown> {
  const pk: Record<string, unknown> = {};
  for (const col of getPrimaryKeyColumns(table)) {
    pk[col.name] = row[col.name];
  }
  return pk;
}

export function ManageDataView() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const rawProfiles = useSyncExternalStore(
    subscribeProfiles,
    readProfilesSnapshot,
    () => null
  );

  const savedProfiles = useMemo<SavedConnectionProfile[]>(() => {
    if (!hydrated || !rawProfiles) return [];
    try {
      const parsed = JSON.parse(rawProfiles);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [hydrated, rawProfiles]);

  // Connection & Schema State
  const [connection, setConnection] = useState<SanitizedConnection | null>(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [loadingConnection, setLoadingConnection] = useState(true);
  const [switchingDb, setSwitchingDb] = useState(false);
  const [refreshingSchema, setRefreshingSchema] = useState(false);
  const [showConnectionModal, setShowConnectionModal] = useState(false);

  // Explorer State
  const [tableFilter, setTableFilter] = useState("");
  const [selectedTableName, setSelectedTableName] = useState<string | null>(
    null
  );
  const [showColumnsPanel, setShowColumnsPanel] = useState(true);

  // Records Table State
  const [tableDetail, setTableDetail] = useState<TableSchema | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [loadedQueryKey, setLoadedQueryKey] = useState("");
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const canBrowse = Boolean(
    connection && schema?.database && selectedTableName
  );
  const currentQueryKey = canBrowse
    ? `${schema?.database ?? ""}::${selectedTableName ?? ""}::${page}::${pageSize}::${activeSearch}`
    : "";
  const loadingRecords =
    manualRefreshing || (canBrowse && loadedQueryKey !== currentQueryKey);

  // Feedback Banners
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Record Modal State (Add / Edit)
  const [modalMode, setModalMode] = useState<"add" | "edit" | null>(null);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(
    null
  );
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [nullFlags, setNullFlags] = useState<Record<string, boolean>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [submittingModal, setSubmittingModal] = useState(false);

  // Delete Confirmation Modal State
  const [deleteTargetRow, setDeleteTargetRow] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingRecord, setDeletingRecord] = useState(false);

  const persistProfiles = useCallback(
    (next: SavedConnectionProfile[]) => {
      try {
        window.localStorage.setItem(STORAGE_PROFILES, JSON.stringify(next));
        window.dispatchEvent(new Event("queryx_profiles_change"));
      } catch {
        // Ignore storage write errors
      }
    },
    []
  );

  const handleSaveProfile = useCallback(
    (profile: SavedConnectionProfile) => {
      const idx = savedProfiles.findIndex((p) => p.id === profile.id);
      const next =
        idx >= 0
          ? savedProfiles.map((p, i) => (i === idx ? profile : p))
          : [...savedProfiles, profile];
      persistProfiles(next);
    },
    [persistProfiles, savedProfiles]
  );

  const handleDeleteProfile = useCallback(
    (id: string) => {
      persistProfiles(savedProfiles.filter((p) => p.id !== id));
    },
    [persistProfiles, savedProfiles]
  );

  const loadRecords = useCallback(
    async (
      tableName: string,
      targetPage: number,
      targetPageSize: number,
      targetSearch: string,
      targetDb?: string
    ) => {
      setManualRefreshing(true);
      setBannerError(null);
      try {
        const qs = new URLSearchParams({
          table: tableName,
          page: String(targetPage),
          pageSize: String(targetPageSize),
        });
        if (targetSearch.trim()) {
          qs.set("search", targetSearch.trim());
        }
        const res = await fetch(`/api/manage-data?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as BrowseResponse;
        if (!res.ok || !data.ok) {
          setBannerError(data.error || "Failed to load records.");
          setRows([]);
          setTotalRows(0);
          return;
        }
        const resolvedPage = data.page ?? targetPage;
        const resolvedPageSize = data.pageSize ?? targetPageSize;
        setTableDetail(data.table ?? null);
        setRows(data.rows ?? []);
        setTotalRows(data.total ?? 0);
        setPage(resolvedPage);
        setPageSize(resolvedPageSize);
        setTotalPages(data.totalPages ?? 1);
        if (targetDb) {
          setLoadedQueryKey(
            `${targetDb}::${tableName}::${resolvedPage}::${resolvedPageSize}::${targetSearch}`
          );
        }
      } catch {
        setBannerError("Network error while loading table records.");
        setRows([]);
      } finally {
        setManualRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/connection", { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (data.connected && data.connection) {
          setConnection(data.connection);
          const nextSchema: DatabaseSchema | null = data.schema ?? null;
          setSchema(nextSchema);
          const firstTable = nextSchema?.tables?.[0]?.name ?? null;
          setSelectedTableName((prev) => {
            if (prev && nextSchema?.tables?.some((t) => t.name === prev)) {
              return prev;
            }
            return firstTable;
          });
        } else {
          setConnection(null);
          setSchema(null);
          setSelectedTableName(null);
          setTableDetail(null);
          setRows([]);
        }
      } catch {
        if (!cancelled) {
          setBannerError("Unable to check database connection status.");
        }
      } finally {
        if (!cancelled) {
          setLoadingConnection(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canBrowse || !selectedTableName || !schema?.database) {
      return;
    }
    let cancelled = false;
    const dbName = schema.database;
    const targetTable = selectedTableName;
    const targetKey = `${dbName}::${targetTable}::${page}::${pageSize}::${activeSearch}`;

    (async () => {
      try {
        const qs = new URLSearchParams({
          table: targetTable,
          page: String(page),
          pageSize: String(pageSize),
        });
        if (activeSearch.trim()) {
          qs.set("search", activeSearch.trim());
        }
        const res = await fetch(`/api/manage-data?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as BrowseResponse;
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          setBannerError(data.error || "Failed to load records.");
          setRows([]);
          setTotalRows(0);
          setLoadedQueryKey(targetKey);
          return;
        }
        const resolvedPage = data.page ?? page;
        const resolvedPageSize = data.pageSize ?? pageSize;
        setBannerError(null);
        setTableDetail(data.table ?? null);
        setRows(data.rows ?? []);
        setTotalRows(data.total ?? 0);
        setPage(resolvedPage);
        setPageSize(resolvedPageSize);
        setTotalPages(data.totalPages ?? 1);
        setLoadedQueryKey(
          `${dbName}::${targetTable}::${resolvedPage}::${resolvedPageSize}::${activeSearch}`
        );
      } catch {
        if (!cancelled) {
          setBannerError("Network error while loading table records.");
          setRows([]);
          setLoadedQueryKey(targetKey);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSearch, canBrowse, page, pageSize, schema?.database, selectedTableName]);

  const activeTableSchema = useMemo<TableSchema | null>(() => {
    if (tableDetail && tableDetail.name === selectedTableName) {
      return tableDetail;
    }
    return schema?.tables.find((t) => t.name === selectedTableName) ?? null;
  }, [schema?.tables, selectedTableName, tableDetail]);

  const primaryKeyCols = useMemo(
    () => (activeTableSchema ? getPrimaryKeyColumns(activeTableSchema) : []),
    [activeTableSchema]
  );

  const filteredTables = useMemo(() => {
    const tables = schema?.tables ?? [];
    const q = tableFilter.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter((t) => t.name.toLowerCase().includes(q));
  }, [schema?.tables, tableFilter]);

  const handleSelectTable = (name: string) => {
    if (name === selectedTableName) return;
    setSelectedTableName(name);
    setPage(1);
    setSearchDraft("");
    setActiveSearch("");
    setBannerError(null);
    setBannerSuccess(null);
  };

  const handleSwitchDatabase = async (dbName: string) => {
    setSwitchingDb(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await fetch("/api/connection", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ database: dbName || null }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBannerError(data.error || "Failed to switch database.");
        return;
      }
      setConnection(data.connection);
      const nextSchema: DatabaseSchema | null = data.schema ?? null;
      setSchema(nextSchema);
      setPage(1);
      setSearchDraft("");
      setActiveSearch("");
      setSelectedTableName(nextSchema?.tables?.[0]?.name ?? null);
    } catch {
      setBannerError("Network error while switching database.");
    } finally {
      setSwitchingDb(false);
    }
  };

  const handleRefreshSchema = async () => {
    setRefreshingSchema(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/schema", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBannerError(data.error || "Failed to refresh schema.");
        return;
      }
      const nextSchema: DatabaseSchema = data.schema;
      setSchema(nextSchema);
      if (selectedTableName) {
        await loadRecords(
          selectedTableName,
          page,
          pageSize,
          activeSearch,
          nextSchema.database ?? undefined
        );
      }
    } catch {
      setBannerError("Network error while refreshing schema.");
    } finally {
      setRefreshingSchema(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchDraft.trim());
  };

  const handleClearSearch = () => {
    setSearchDraft("");
    setActiveSearch("");
    setPage(1);
  };

  const openAddModal = () => {
    if (!activeTableSchema) return;
    const initValues: Record<string, string> = {};
    const initNulls: Record<string, boolean> = {};
    for (const col of activeTableSchema.columns) {
      initValues[col.name] = "";
      initNulls[col.name] = false;
    }
    setFormValues(initValues);
    setNullFlags(initNulls);
    setEditingRow(null);
    setModalError(null);
    setModalMode("add");
  };

  const openEditModal = (row: Record<string, unknown>) => {
    if (!activeTableSchema || primaryKeyCols.length === 0) return;
    const initValues: Record<string, string> = {};
    const initNulls: Record<string, boolean> = {};
    for (const col of activeTableSchema.columns) {
      const raw = row[col.name];
      initValues[col.name] = toEditableInputValue(col, raw);
      initNulls[col.name] = col.nullable && (raw === null || raw === undefined);
    }
    setFormValues(initValues);
    setNullFlags(initNulls);
    setEditingRow(row);
    setModalError(null);
    setModalMode("edit");
  };

  const closeRecordModal = () => {
    if (submittingModal) return;
    setModalMode(null);
    setEditingRow(null);
    setModalError(null);
  };

  const handleSubmitRecordModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTableSchema || !modalMode) return;

    setModalError(null);
    const pkSet = new Set(primaryKeyCols.map((c) => c.name));

    if (modalMode === "add") {
      const payloadValues: Record<string, unknown> = {};
      for (const col of activeTableSchema.columns) {
        if (isGeneratedColumn(col)) continue;
        const isNull = Boolean(nullFlags[col.name]);
        const rawStr = formValues[col.name] ?? "";

        if (isNull && col.nullable) {
          payloadValues[col.name] = null;
          continue;
        }
        if (isAutoIncrementColumn(col) && rawStr.trim() === "") {
          continue;
        }
        if (isFieldRequiredOnInsert(col) && rawStr.trim() === "") {
          setModalError(`Please fill in required field "${col.name}".`);
          return;
        }
        if (rawStr.trim() === "" && col.defaultValue !== null) {
          continue;
        }
        payloadValues[col.name] = rawStr;
      }

      setSubmittingModal(true);
      try {
        const res = await fetch("/api/manage-data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            table: activeTableSchema.name,
            values: payloadValues,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setModalError(data.error || "Failed to insert record.");
          return;
        }
        setModalMode(null);
        setBannerSuccess(
          data.insertId
            ? `Added new record to "${activeTableSchema.name}" (ID ${data.insertId}).`
            : `Added new record to "${activeTableSchema.name}".`
        );
        await loadRecords(
          activeTableSchema.name,
          page,
          pageSize,
          activeSearch,
          schema?.database ?? undefined
        );
      } catch {
        setModalError("Network error while creating record.");
      } finally {
        setSubmittingModal(false);
      }
      return;
    }

    // Edit Mode
    if (!editingRow) return;
    const primaryKey = extractPrimaryKeyRecord(activeTableSchema, editingRow);
    const updates: Record<string, unknown> = {};

    for (const col of activeTableSchema.columns) {
      if (pkSet.has(col.name) || isGeneratedColumn(col)) continue;

      const isNull = Boolean(nullFlags[col.name]);
      const rawStr = formValues[col.name] ?? "";
      const originalRaw = editingRow[col.name];
      const originalWasNull = originalRaw === null || originalRaw === undefined;
      const originalStr = toEditableInputValue(col, originalRaw);

      if (isNull && col.nullable) {
        if (!originalWasNull) {
          updates[col.name] = null;
        }
        continue;
      }

      if (isFieldRequiredOnUpdate(col) && rawStr.trim() === "") {
        setModalError(`Field "${col.name}" cannot be empty (NOT NULL).`);
        return;
      }

      if (originalWasNull && rawStr.trim() === "" && col.nullable) {
        continue;
      }

      if (rawStr !== originalStr || originalWasNull !== isNull) {
        updates[col.name] = rawStr.trim() === "" && col.nullable ? null : rawStr;
      }
    }

    if (Object.keys(updates).length === 0) {
      setModalError("No changes were made to this record.");
      return;
    }

    setSubmittingModal(true);
    try {
      const res = await fetch("/api/manage-data", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: activeTableSchema.name,
          primaryKey,
          updates,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Failed to update record.");
        return;
      }
      setModalMode(null);
      setEditingRow(null);
      setBannerSuccess(`Updated record in "${activeTableSchema.name}".`);
      await loadRecords(
        activeTableSchema.name,
        page,
        pageSize,
        activeSearch,
        schema?.database ?? undefined
      );
    } catch {
      setModalError("Network error while updating record.");
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeTableSchema || !deleteTargetRow || primaryKeyCols.length === 0) {
      return;
    }
    setDeletingRecord(true);
    setDeleteError(null);
    const primaryKey = extractPrimaryKeyRecord(
      activeTableSchema,
      deleteTargetRow
    );
    try {
      const res = await fetch("/api/manage-data", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: activeTableSchema.name,
          primaryKey,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDeleteError(data.error || "Failed to delete record.");
        return;
      }
      setDeleteTargetRow(null);
      setBannerSuccess(`Deleted record from "${activeTableSchema.name}".`);
      await loadRecords(
        activeTableSchema.name,
        page,
        pageSize,
        activeSearch,
        schema?.database ?? undefined
      );
    } catch {
      setDeleteError("Network error while deleting record.");
    } finally {
      setDeletingRecord(false);
    }
  };

  const fkMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!activeTableSchema) return map;
    for (const fk of activeTableSchema.foreignKeys) {
      map.set(fk.column, `${fk.referencedTable}.${fk.referencedColumn}`);
    }
    return map;
  }, [activeTableSchema]);

  const startIndex = totalRows === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalRows);

  return (
    <div className="h-full overflow-y-auto bg-[var(--background)]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--border)] pb-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
              Manage Data
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Browse tables and safely add, edit, or delete records using
              schema-validated parameterized queries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Connection status pill (no credentials exposed) */}
            <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)]">
              <span
                className={`h-2 w-2 rounded-full ${
                  connection
                    ? "bg-emerald-500"
                    : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span>{connection ? "Connected" : "Disconnected"}</span>
              {schema?.database && (
                <span className="text-[var(--muted)]">
                  · {schema.database}
                </span>
              )}
            </div>

            {connection && schema && schema.databases.length > 0 && (
              <select
                aria-label="Select active database"
                value={schema.database ?? ""}
                disabled={switchingDb}
                onChange={(e) => void handleSwitchDatabase(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--foreground)] outline-none focus:border-[var(--accent)] dark:[color-scheme:dark]"
              >
                <option value="" disabled>
                  Select database
                </option>
                {schema.databases.map((db) => (
                  <option key={db} value={db}>
                    {db}
                  </option>
                ))}
              </select>
            )}

            {connection && (
              <button
                type="button"
                onClick={() => void handleRefreshSchema()}
                disabled={refreshingSchema}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    refreshingSchema ? "animate-spin" : ""
                  }`}
                />
                Refresh
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConnectionModal(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
            >
              <Database className="h-3.5 w-3.5" />
              {connection ? "Connection" : "Connect MySQL"}
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        {bannerSuccess && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{bannerSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerSuccess(null)}
              className="rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              aria-label="Dismiss success message"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {bannerError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-sm text-red-800 dark:text-red-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
              aria-label="Dismiss error message"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Loading Connection State */}
        {loadingConnection ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-16 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--muted)]" />
            <p className="mt-3 text-sm text-[var(--muted)]">
              Checking active database connection...
            </p>
          </div>
        ) : !connection ? (
          /* Disconnected Empty State */
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]">
              <Database className="h-5 w-5 text-[var(--muted)]" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--foreground)]">
              No MySQL database connected
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--muted)]">
              Connect to your MySQL server to browse tables and add, edit, or
              delete records securely.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowConnectionModal(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-sm font-medium text-white transition-colors"
              >
                <Database className="h-4 w-4" />
                Connect to MySQL
              </button>
              <Link
                href="/settings"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                <Settings className="h-4 w-4" />
                Database Settings
              </Link>
            </div>
          </div>
        ) : !schema?.database ? (
          /* Connected without selected database */
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]">
              <Database className="h-5 w-5 text-[var(--muted)]" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--foreground)]">
              Select a database to explore
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--muted)]">
              Your MySQL server connection is active, but no default database is
              currently selected. Choose a database from the selector above.
            </p>
            {schema?.databases && schema.databases.length > 0 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {schema.databases.slice(0, 8).map((db) => (
                  <button
                    key={db}
                    type="button"
                    onClick={() => void handleSwitchDatabase(db)}
                    disabled={switchingDb}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    {db}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Connected Explorer + Records Workspace */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
            {/* Left Sidebar: Database Tables & Columns */}
            <aside className="lg:col-span-3 space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden">
                <div className="border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Table2 className="h-4 w-4 text-[var(--muted)]" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                      Tables ({schema.tables.length})
                    </h2>
                  </div>
                </div>

                <div className="p-2.5 border-b border-[var(--border)]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={tableFilter}
                      onChange={(e) => setTableFilter(e.target.value)}
                      placeholder="Filter tables..."
                      className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-8 pr-2.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
                  {filteredTables.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-[var(--muted)]">
                      {schema.tables.length === 0
                        ? "No tables found in this database."
                        : "No matching tables."}
                    </p>
                  ) : (
                    filteredTables.map((t) => {
                      const active = t.name === selectedTableName;
                      return (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => handleSelectTable(t.name)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? "bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA] font-medium"
                              : "text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                          }`}
                        >
                          <span className="truncate font-mono">{t.name}</span>
                          <span className="ml-2 shrink-0 text-[11px] text-[var(--muted)]">
                            ~{t.rowEstimate}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Selected Table Columns Schema */}
              {activeTableSchema && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowColumnsPanel((v) => !v)}
                    className="flex w-full items-center justify-between border-b border-[var(--border)] px-4 py-3 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <Columns3 className="h-4 w-4 text-[var(--muted)]" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                        Columns ({activeTableSchema.columns.length})
                      </h3>
                    </div>
                    <span className="text-[11px] text-[var(--muted)]">
                      {showColumnsPanel ? "Hide" : "Show"}
                    </span>
                  </button>

                  {showColumnsPanel && (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border)]">
                      {activeTableSchema.columns.map((col) => {
                        const fkTarget = fkMap.get(col.name);
                        return (
                          <div
                            key={col.name}
                            className="px-3.5 py-2 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-medium text-[var(--foreground)] truncate">
                                {col.name}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-[var(--muted)]">
                                {col.type}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {col.key === "PRI" && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                                  <KeyRound className="h-2.5 w-2.5" />
                                  PRI
                                </span>
                              )}
                              {fkTarget && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 dark:bg-blue-950/50 px-1.5 py-0.5 text-[10px] font-medium text-blue-800 dark:text-blue-300">
                                  <Link2 className="h-2.5 w-2.5" />
                                  FK → {fkTarget}
                                </span>
                              )}
                              {isAutoIncrementColumn(col) && (
                                <span className="rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                                  AUTO
                                </span>
                              )}
                              {col.nullable && (
                                <span className="rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                                  NULL
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </aside>

            {/* Right Main Panel: Paginated Records Browser */}
            <section className="lg:col-span-9 space-y-4">
              {!activeTableSchema ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
                  <Table2 className="mx-auto h-8 w-8 text-[var(--muted)]" />
                  <h2 className="mt-3 text-sm font-semibold text-[var(--foreground)]">
                    Select a table
                  </h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Pick a table from the explorer to view and manage its
                    records.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden">
                  {/* Table Toolbar */}
                  <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-mono text-sm font-semibold text-[var(--foreground)]">
                        {activeTableSchema.name}
                      </h2>
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                        {totalRows} {totalRows === 1 ? "record" : "records"}
                      </span>
                      {primaryKeyCols.length === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          No primary key · Edit/Delete disabled
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <form
                        onSubmit={handleSearchSubmit}
                        className="flex items-center gap-1.5"
                      >
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                          <input
                            type="text"
                            value={searchDraft}
                            onChange={(e) => setSearchDraft(e.target.value)}
                            placeholder="Search records..."
                            className="h-8 w-44 sm:w-52 rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-8 pr-7 text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--accent)]"
                          />
                          {(searchDraft || activeSearch) && (
                            <button
                              type="button"
                              onClick={handleClearSearch}
                              aria-label="Clear search"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <button
                          type="submit"
                          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                        >
                          Find
                        </button>
                      </form>

                      <button
                        type="button"
                        onClick={openAddModal}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Record
                      </button>
                    </div>
                  </div>

                  {/* Missing PK safety note */}
                  {primaryKeyCols.length === 0 && (
                    <div className="border-b border-[var(--border)] bg-amber-50/70 dark:bg-amber-950/20 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        This table has no primary key. Browsing and inserting
                        are enabled, while editing and deleting rows are
                        disabled to prevent accidental multi-row updates.
                      </span>
                    </div>
                  )}

                  {/* Records Data Table */}
                  {loadingRecords ? (
                    <div className="flex flex-col items-center justify-center py-16">
                      <Loader2 className="h-5 w-5 animate-spin text-[var(--muted)]" />
                      <p className="mt-2.5 text-xs text-[var(--muted)]">
                        Loading records from {activeTableSchema.name}...
                      </p>
                    </div>
                  ) : rows.length === 0 ? (
                    <div className="py-14 px-6 text-center">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        {activeSearch
                          ? "No matching records found"
                          : "No records in this table"}
                      </p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {activeSearch
                          ? `No rows matched "${activeSearch}".`
                          : "Add your first record to get started."}
                      </p>
                      <div className="mt-4 flex justify-center gap-2">
                        {activeSearch ? (
                          <button
                            type="button"
                            onClick={handleClearSearch}
                            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                          >
                            Clear Filter
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={openAddModal}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add Record
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border)] bg-[var(--surface)]">
                            {activeTableSchema.columns.map((col) => (
                              <th
                                key={col.name}
                                className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-[var(--foreground)]"
                              >
                                <span className="inline-flex items-center gap-1">
                                  {col.key === "PRI" && (
                                    <KeyRound className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                                  )}
                                  {col.name}
                                </span>
                              </th>
                            ))}
                            <th className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold text-[var(--muted)]">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {rows.map((row, rowIdx) => {
                            const pkDisabled = primaryKeyCols.length === 0;
                            return (
                              <tr
                                key={rowIdx}
                                className="hover:bg-[var(--surface-hover)] transition-colors"
                              >
                                {activeTableSchema.columns.map((col) => {
                                  const cell = formatCellDisplay(row[col.name]);
                                  return (
                                    <td
                                      key={col.name}
                                      title={cell.text}
                                      className="max-w-[220px] truncate whitespace-nowrap px-3.5 py-2.5"
                                    >
                                      {cell.isNull ? (
                                        <span className="italic text-[var(--muted)]">
                                          NULL
                                        </span>
                                      ) : (
                                        <span className="text-[var(--foreground)]">
                                          {cell.text}
                                        </span>
                                      )}
                                    </td>
                                  );
                                })}
                                <td className="whitespace-nowrap px-3.5 py-2 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={pkDisabled}
                                      onClick={() => openEditModal(row)}
                                      title={
                                        pkDisabled
                                          ? "Editing requires a primary key"
                                          : "Edit record"
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      disabled={pkDisabled}
                                      onClick={() => {
                                        setDeleteError(null);
                                        setDeleteTargetRow(row);
                                      }}
                                      title={
                                        pkDisabled
                                          ? "Deleting requires a primary key"
                                          : "Delete record"
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Pagination Footer */}
                  <div className="flex flex-col gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <span>
                        Showing {startIndex}–{endIndex} of {totalRows}
                      </span>
                      <label className="inline-flex items-center gap-1.5">
                        <span>Rows:</span>
                        <select
                          value={pageSize}
                          onChange={(e) => {
                            setPageSize(Number(e.target.value));
                            setPage(1);
                          }}
                          className="h-7 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2 text-xs text-[var(--foreground)] outline-none dark:[color-scheme:dark]"
                        >
                          <option value={10}>10</option>
                          <option value={20}>20</option>
                          <option value={50}>50</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <span>
                        Page {page} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={page <= 1 || loadingRecords}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages || loadingRecords}
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Add / Edit Record Modal */}
      {modalMode && activeTableSchema && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/65 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-xl rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  {modalMode === "add" ? "Add Record" : "Edit Record"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)] font-mono">
                  {activeTableSchema.name}
                </p>
              </div>
              <button
                type="button"
                onClick={closeRecordModal}
                disabled={submittingModal}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitRecordModal}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
            >
              {modalError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {activeTableSchema.columns.map((col) => {
                const isPk = col.key === "PRI";
                const isAuto = isAutoIncrementColumn(col);
                const isGen = isGeneratedColumn(col);
                const required =
                  modalMode === "add"
                    ? isFieldRequiredOnInsert(col)
                    : !isPk && isFieldRequiredOnUpdate(col);
                const readOnly =
                  isGen || (modalMode === "edit" && isPk);
                const inputKind = getColumnInputKind(col);
                const enumOptions =
                  inputKind === "enum" ? parseEnumOptions(col.type) : null;
                const isSetNull = Boolean(nullFlags[col.name]);
                const fkTarget = fkMap.get(col.name);
                const value = formValues[col.name] ?? "";

                return (
                  <div key={col.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
                        <span className="font-mono">{col.name}</span>
                        {required && !readOnly && (
                          <span className="text-red-500">*</span>
                        )}
                        <span className="font-mono text-[11px] font-normal text-[var(--muted)]">
                          ({col.type})
                        </span>
                        {isPk && (
                          <span className="rounded bg-amber-100 dark:bg-amber-950/50 px-1.5 py-0.5 text-[10px] text-amber-800 dark:text-amber-300">
                            PRI
                          </span>
                        )}
                        {isAuto && (
                          <span className="rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                            AUTO
                          </span>
                        )}
                        {fkTarget && (
                          <span className="rounded bg-blue-100 dark:bg-blue-950/50 px-1.5 py-0.5 text-[10px] text-blue-800 dark:text-blue-300">
                            FK → {fkTarget}
                          </span>
                        )}
                      </label>

                      {col.nullable && !readOnly && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isSetNull}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setNullFlags((prev) => ({
                                ...prev,
                                [col.name]: checked,
                              }));
                              if (checked) {
                                setFormValues((prev) => ({
                                  ...prev,
                                  [col.name]: "",
                                }));
                              }
                            }}
                            className="rounded border-[var(--border)]"
                          />
                          Set NULL
                        </label>
                      )}
                    </div>

                    {readOnly ? (
                      <input
                        type="text"
                        disabled
                        value={
                          isGen
                            ? "(generated column)"
                            : value || "(auto)"
                        }
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-mono text-[var(--muted)]"
                      />
                    ) : enumOptions ? (
                      <select
                        disabled={isSetNull}
                        value={value}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [col.name]: e.target.value,
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50 dark:[color-scheme:dark]"
                      >
                        <option value="">
                          {isSetNull
                            ? "NULL"
                            : col.defaultValue !== null
                            ? `Default (${col.defaultValue})`
                            : "-- Select value --"}
                        </option>
                        {enumOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : inputKind === "boolean" ? (
                      <select
                        disabled={isSetNull}
                        value={value}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [col.name]: e.target.value,
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50 dark:[color-scheme:dark]"
                      >
                        <option value="">
                          {isSetNull ? "NULL" : "-- Select boolean --"}
                        </option>
                        <option value="1">True (1)</option>
                        <option value="0">False (0)</option>
                      </select>
                    ) : inputKind === "textarea" || inputKind === "json" ? (
                      <textarea
                        rows={3}
                        disabled={isSetNull}
                        value={value}
                        placeholder={
                          isSetNull
                            ? "NULL"
                            : inputKind === "json"
                            ? '{"key": "value"}'
                            : undefined
                        }
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [col.name]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] font-mono outline-none focus:border-[var(--accent)] disabled:opacity-50"
                      />
                    ) : (
                      <input
                        type={
                          inputKind === "integer" || inputKind === "decimal"
                            ? "number"
                            : inputKind === "date"
                            ? "date"
                            : "text"
                        }
                        step={
                          inputKind === "integer"
                            ? "1"
                            : inputKind === "decimal"
                            ? "any"
                            : undefined
                        }
                        disabled={isSetNull}
                        value={value}
                        placeholder={
                          isSetNull
                            ? "NULL"
                            : isAuto
                            ? "Leave blank to auto-generate"
                            : inputKind === "datetime"
                            ? "YYYY-MM-DD HH:MM:SS"
                            : col.defaultValue !== null
                            ? `Default: ${col.defaultValue}`
                            : undefined
                        }
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [col.name]: e.target.value,
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:opacity-50 dark:[color-scheme:dark]"
                      />
                    )}
                  </div>
                );
              })}

              <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={closeRecordModal}
                  disabled={submittingModal}
                  className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingModal}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 text-xs font-medium text-white disabled:opacity-50"
                >
                  {submittingModal && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {modalMode === "add" ? "Insert Record" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Explicit Delete Confirmation Dialog */}
      {deleteTargetRow && activeTableSchema && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/65 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-300">
                  <Trash2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Confirm Record Deletion
                  </h2>
                  <p className="text-xs text-[var(--muted)]">
                    This action permanently deletes one record.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingRecord}
                onClick={() => setDeleteTargetRow(null)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-hover)]"
                aria-label="Close confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3">
              {deleteError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-800 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{deleteError}</span>
                </div>
              )}

              <p className="text-xs text-[var(--foreground)]">
                Are you sure you want to delete this record from{" "}
                <span className="font-mono font-semibold">
                  {activeTableSchema.name}
                </span>
                ?
              </p>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5 max-h-48 overflow-y-auto">
                {primaryKeyCols.map((pk) => (
                  <div
                    key={pk.name}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      {pk.name} (PK)
                    </span>
                    <span className="font-mono text-[var(--foreground)] truncate">
                      {formatCellDisplay(deleteTargetRow[pk.name]).text}
                    </span>
                  </div>
                ))}
                {activeTableSchema.columns
                  .filter((c) => c.key !== "PRI")
                  .slice(0, 4)
                  .map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono text-[var(--muted)]">
                        {c.name}
                      </span>
                      <span className="text-[var(--foreground)] truncate max-w-[200px]">
                        {formatCellDisplay(deleteTargetRow[c.name]).text}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] px-5 py-3.5 bg-[var(--surface)]">
              <button
                type="button"
                disabled={deletingRecord}
                onClick={() => setDeleteTargetRow(null)}
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRecord}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 px-3.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {deletingRecord && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Connection Modal */}
      {showConnectionModal && (
        <ConnectionModal
          onClose={() => setShowConnectionModal(false)}
          activeConnection={connection}
          savedProfiles={savedProfiles}
          onSaveProfile={handleSaveProfile}
          onDeleteProfile={handleDeleteProfile}
          onConnected={(nextConn, nextSchema) => {
            setConnection(nextConn);
            setSchema(nextSchema);
            setSelectedTableName(nextSchema.tables?.[0]?.name ?? null);
            setPage(1);
            setSearchDraft("");
            setActiveSearch("");
            setBannerError(null);
            setShowConnectionModal(false);
          }}
          onDisconnected={() => {
            setConnection(null);
            setSchema(null);
            setSelectedTableName(null);
            setTableDetail(null);
            setRows([]);
            setShowConnectionModal(false);
          }}
        />
      )}
    </div>
  );
}
