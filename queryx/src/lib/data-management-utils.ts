import type { ColumnSchema, DatabaseSchema, TableSchema } from "@/types";

export interface ParameterizedQuery {
  sql: string;
  params: unknown[];
}

export function escapeIdentifier(identifier: string): string {
  return `\`${identifier.replace(/`/g, "``")}\``;
}

export function isAutoIncrementColumn(col: ColumnSchema): boolean {
  return col.extra.toLowerCase().includes("auto_increment");
}

export function isGeneratedColumn(col: ColumnSchema): boolean {
  const extra = col.extra.toLowerCase();
  return (
    extra.includes("generated") ||
    extra.includes("virtual") ||
    extra.includes("stored")
  );
}

export function getPrimaryKeyColumns(table: TableSchema): ColumnSchema[] {
  return table.columns.filter((c) => c.key === "PRI");
}

export function parseEnumOptions(columnType: string): string[] | null {
  const match = columnType.trim().match(/^enum\((.+)\)$/i);
  if (!match) return null;
  const inner = match[1];
  const values: string[] = [];
  const regex = /'((?:\\.|''|[^'])*)'/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(inner)) !== null) {
    values.push(m[1].replace(/''/g, "'").replace(/\\'/g, "'"));
  }
  return values.length > 0 ? values : null;
}

export function getColumnInputKind(
  col: ColumnSchema
):
  | "boolean"
  | "integer"
  | "decimal"
  | "date"
  | "datetime"
  | "json"
  | "enum"
  | "textarea"
  | "text" {
  const lower = col.type.trim().toLowerCase();
  if (/^enum\(/i.test(lower)) return "enum";
  if (lower === "tinyint(1)" || lower === "boolean" || lower === "bool") {
    return "boolean";
  }
  if (/^(?:tinyint|smallint|mediumint|int|integer|bigint)\b/.test(lower)) {
    return "integer";
  }
  if (/^(?:decimal|numeric|float|double|real)\b/.test(lower)) {
    return "decimal";
  }
  if (/^date$/.test(lower)) return "date";
  if (/^(?:datetime|timestamp)\b/.test(lower)) return "datetime";
  if (lower === "json") return "json";
  if (/(?:text|blob)\b/.test(lower)) return "textarea";
  return "text";
}

export function isFieldRequiredOnInsert(col: ColumnSchema): boolean {
  if (isAutoIncrementColumn(col) || isGeneratedColumn(col)) return false;
  if (col.nullable) return false;
  if (col.defaultValue !== null) return false;
  return true;
}

export function isFieldRequiredOnUpdate(col: ColumnSchema): boolean {
  if (isGeneratedColumn(col)) return false;
  return !col.nullable;
}

/**
 * Verify a table name exists in the active database schema.
 */
export function resolveVerifiedTable(
  schema: DatabaseSchema,
  tableName: string
): TableSchema {
  if (!schema.database) {
    throw new Error("No active database is selected.");
  }
  const trimmed = tableName.trim();
  const table = schema.tables.find((t) => t.name === trimmed);
  if (!table) {
    throw new Error(
      `Table "${trimmed}" was not found in database "${schema.database}".`
    );
  }
  return table;
}

function normalizeDateTimeString(raw: string): string | null {
  const trimmed = raw.trim();
  // Match YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm(:ss) or ISO with Z
  const isoMatch = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/
  );
  if (isoMatch) {
    return `${isoMatch[1]} ${isoMatch[2]}:${isoMatch[3] ?? "00"}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed} 00:00:00`;
  }
  return null;
}

/**
 * Validate and coerce a single column input value according to its schema type.
 */
export function coerceColumnValue(
  col: ColumnSchema,
  rawValue: unknown,
  mode: "insert" | "update"
): { include: boolean; value: unknown; error?: string } {
  const isEmptyString =
    typeof rawValue === "string" && rawValue.trim() === "";
  const isNullish = rawValue === null || rawValue === undefined;

  if (isNullish || isEmptyString) {
    if (
      mode === "insert" &&
      (isAutoIncrementColumn(col) || col.defaultValue !== null) &&
      rawValue !== null
    ) {
      return { include: false, value: undefined };
    }
    if (col.nullable) {
      return { include: true, value: null };
    }
    if (mode === "insert" && (isAutoIncrementColumn(col) || col.defaultValue !== null)) {
      return { include: false, value: undefined };
    }
    return {
      include: false,
      value: undefined,
      error: `Column "${col.name}" cannot be empty (NOT NULL).`,
    };
  }

  const kind = getColumnInputKind(col);
  const str = typeof rawValue === "string" ? rawValue.trim() : String(rawValue);

  switch (kind) {
    case "boolean": {
      if (rawValue === true || str === "1" || str.toLowerCase() === "true") {
        return { include: true, value: 1 };
      }
      if (rawValue === false || str === "0" || str.toLowerCase() === "false") {
        return { include: true, value: 0 };
      }
      return {
        include: false,
        value: undefined,
        error: `Column "${col.name}" must be true/false or 1/0.`,
      };
    }
    case "integer": {
      if (!/^-?\d+$/.test(str)) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must be a valid integer.`,
        };
      }
      const asNum = Number(str);
      return {
        include: true,
        value: Number.isSafeInteger(asNum) ? asNum : str,
      };
    }
    case "decimal": {
      if (!/^-?\d+(?:\.\d+)?$/.test(str)) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must be a valid number.`,
        };
      }
      const asNum = Number(str);
      if (!Number.isFinite(asNum)) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" is out of numeric range.`,
        };
      }
      return { include: true, value: str };
    }
    case "date": {
      const dateMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
      if (!dateMatch || Number.isNaN(Date.parse(dateMatch[1]))) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must be a valid date (YYYY-MM-DD).`,
        };
      }
      return { include: true, value: dateMatch[1] };
    }
    case "datetime": {
      const normalized = normalizeDateTimeString(str);
      if (!normalized) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must be a valid datetime (YYYY-MM-DD HH:MM:SS).`,
        };
      }
      return { include: true, value: normalized };
    }
    case "json": {
      try {
        const parsed =
          typeof rawValue === "object" ? rawValue : JSON.parse(str);
        return { include: true, value: JSON.stringify(parsed) };
      } catch {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must contain valid JSON.`,
        };
      }
    }
    case "enum": {
      const allowed = parseEnumOptions(col.type);
      const rawStr = typeof rawValue === "string" ? rawValue : String(rawValue);
      if (allowed && !allowed.includes(rawStr)) {
        return {
          include: false,
          value: undefined,
          error: `Column "${col.name}" must be one of: ${allowed.join(", ")}.`,
        };
      }
      return { include: true, value: rawStr };
    }
    default:
      return {
        include: true,
        value: typeof rawValue === "string" ? rawValue : String(rawValue),
      };
  }
}

/**
 * Build a parameterized INSERT statement validated against the table schema.
 */
export function buildParameterizedInsert(
  table: TableSchema,
  values: Record<string, unknown>
): ParameterizedQuery {
  const colMap = new Map(table.columns.map((c) => [c.name, c]));
  for (const key of Object.keys(values)) {
    if (!colMap.has(key)) {
      throw new Error(`Unknown column "${key}" on table "${table.name}".`);
    }
  }

  const insertCols: string[] = [];
  const params: unknown[] = [];

  for (const col of table.columns) {
    if (isGeneratedColumn(col)) continue;
    const hasProp = Object.prototype.hasOwnProperty.call(values, col.name);
    const rawVal = hasProp ? values[col.name] : undefined;

    if (!hasProp && isAutoIncrementColumn(col)) continue;

    const coerced = coerceColumnValue(col, rawVal, "insert");
    if (coerced.error) {
      throw new Error(coerced.error);
    }
    if (coerced.include) {
      insertCols.push(escapeIdentifier(col.name));
      params.push(coerced.value);
    }
  }

  const tableSql = escapeIdentifier(table.name);
  if (insertCols.length === 0) {
    return { sql: `INSERT INTO ${tableSql} () VALUES ()`, params: [] };
  }

  const placeholders = insertCols.map(() => "?").join(", ");
  return {
    sql: `INSERT INTO ${tableSql} (${insertCols.join(", ")}) VALUES (${placeholders})`,
    params,
  };
}

function buildPrimaryKeyWhere(
  table: TableSchema,
  primaryKey: Record<string, unknown>
): { whereClause: string; params: unknown[] } {
  const pkCols = getPrimaryKeyColumns(table);
  if (pkCols.length === 0) {
    throw new Error(
      `Table "${table.name}" has no primary key. Row modification is disabled for safety.`
    );
  }

  const clauses: string[] = [];
  const params: unknown[] = [];
  for (const pk of pkCols) {
    const val = primaryKey[pk.name];
    if (val === undefined || val === null || val === "") {
      throw new Error(`Primary key value for "${pk.name}" is required.`);
    }
    clauses.push(`${escapeIdentifier(pk.name)} = ?`);
    params.push(val);
  }

  return { whereClause: clauses.join(" AND "), params };
}

/**
 * Build a parameterized single-row UPDATE statement keyed by primary key.
 */
export function buildParameterizedUpdate(
  table: TableSchema,
  primaryKey: Record<string, unknown>,
  updates: Record<string, unknown>
): ParameterizedQuery {
  const colMap = new Map(table.columns.map((c) => [c.name, c]));
  const pkSet = new Set(getPrimaryKeyColumns(table).map((c) => c.name));

  const setClauses: string[] = [];
  const setParams: unknown[] = [];

  for (const [colName, rawVal] of Object.entries(updates)) {
    const col = colMap.get(colName);
    if (!col) {
      throw new Error(`Unknown column "${colName}" on table "${table.name}".`);
    }
    if (pkSet.has(colName)) {
      throw new Error(
        `Primary key column "${colName}" cannot be modified during row edit.`
      );
    }
    if (isGeneratedColumn(col)) {
      throw new Error(`Generated column "${colName}" cannot be modified.`);
    }

    const coerced = coerceColumnValue(col, rawVal, "update");
    if (coerced.error) {
      throw new Error(coerced.error);
    }
    if (coerced.include) {
      setClauses.push(`${escapeIdentifier(colName)} = ?`);
      setParams.push(coerced.value);
    }
  }

  if (setClauses.length === 0) {
    throw new Error("No valid fields were provided to update.");
  }

  const { whereClause, params: whereParams } = buildPrimaryKeyWhere(
    table,
    primaryKey
  );

  return {
    sql: `UPDATE ${escapeIdentifier(table.name)} SET ${setClauses.join(
      ", "
    )} WHERE ${whereClause} LIMIT 1`,
    params: [...setParams, ...whereParams],
  };
}

/**
 * Build a parameterized single-row DELETE statement keyed by primary key.
 */
export function buildParameterizedDelete(
  table: TableSchema,
  primaryKey: Record<string, unknown>
): ParameterizedQuery {
  const { whereClause, params } = buildPrimaryKeyWhere(table, primaryKey);
  return {
    sql: `DELETE FROM ${escapeIdentifier(table.name)} WHERE ${whereClause} LIMIT 1`,
    params,
  };
}

/**
 * Build a parameterized paginated SELECT + COUNT query for a verified table.
 */
export function buildParameterizedBrowse(params: {
  table: TableSchema;
  page: number;
  pageSize: number;
  search?: string;
}): {
  countQuery: ParameterizedQuery;
  dataQuery: ParameterizedQuery;
  page: number;
  pageSize: number;
} {
  const { table, search } = params;
  const pageSize = Math.min(Math.max(Math.trunc(params.pageSize) || 20, 1), 100);
  const page = Math.max(Math.trunc(params.page) || 1, 1);
  const offset = (page - 1) * pageSize;

  const tableSql = escapeIdentifier(table.name);
  const trimmedSearch = search?.trim() ?? "";

  let whereClause = "";
  const whereParams: unknown[] = [];

  if (trimmedSearch.length > 0 && table.columns.length > 0) {
    const searchable = table.columns.filter(
      (c) => !/(?:blob|binary)\b/i.test(c.type)
    );
    if (searchable.length > 0) {
      const likeTerm = `%${trimmedSearch}%`;
      const likes = searchable.map((c) => {
        whereParams.push(likeTerm);
        return `CAST(${escapeIdentifier(c.name)} AS CHAR) LIKE ?`;
      });
      whereClause = ` WHERE (${likes.join(" OR ")})`;
    }
  }

  const pkCols = getPrimaryKeyColumns(table);
  const orderBy =
    pkCols.length > 0
      ? ` ORDER BY ${pkCols.map((c) => escapeIdentifier(c.name)).join(", ")} ASC`
      : "";

  return {
    countQuery: {
      sql: `SELECT COUNT(*) AS total FROM ${tableSql}${whereClause}`,
      params: whereParams,
    },
    dataQuery: {
      sql: `SELECT * FROM ${tableSql}${whereClause}${orderBy} LIMIT ? OFFSET ?`,
      params: [...whereParams, pageSize, offset],
    },
    page,
    pageSize,
  };
}

/**
 * Map MySQL constraint & permission errors into clear user-facing messages.
 */
export function formatManageDataError(err: unknown): string {
  if (!err || typeof err !== "object") return "Database operation failed.";
  const e = err as { code?: string; message?: string };
  switch (e.code) {
    case "ER_DUP_ENTRY":
      return "A record with this unique or primary key value already exists.";
    case "ER_NO_REFERENCED_ROW_2":
    case "ER_NO_REFERENCED_ROW":
      return "Foreign key constraint failed: the referenced parent record does not exist.";
    case "ER_ROW_IS_REFERENCED_2":
    case "ER_ROW_IS_REFERENCED":
      return "Cannot delete or update this record because other table rows reference it via a foreign key.";
    case "ER_DATA_TOO_LONG":
      return "One of the values exceeds the maximum length allowed by its column.";
    case "ER_BAD_NULL_ERROR":
      return "A required (NOT NULL) column was given a NULL value.";
    default:
      return e.message || "Database operation failed.";
  }
}
