import mysql from "mysql2/promise";
import type { FieldPacket, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  ColumnSchema,
  DatabaseSchema,
  ForeignKeySchema,
  MysqlConnectionInput,
  SanitizedConnection,
  StatementExecutionResult,
  TableSchema,
} from "@/types";
import { classifySqlStatement, extractTargetDatabase } from "@/lib/sql-safety";
import {
  buildParameterizedBrowse,
  buildParameterizedDelete,
  buildParameterizedInsert,
  buildParameterizedUpdate,
  formatManageDataError,
  resolveVerifiedTable,
} from "@/lib/data-management-utils";

const SYSTEM_DATABASES = new Set([
  "information_schema",
  "mysql",
  "performance_schema",
  "sys",
]);

const MAX_RETURNED_ROWS = 500;

export function sanitizeConnection(
  config: MysqlConnectionInput
): SanitizedConnection {
  return {
    host: config.host,
    port: Number(config.port) || 3306,
    user: config.user,
    database: config.database?.trim() || null,
    ssl: Boolean(config.ssl),
  };
}

export function formatMysqlError(err: unknown): string {
  if (!err || typeof err !== "object") return "Unknown MySQL error.";
  const e = err as { code?: string; errno?: number; message?: string };
  const msg = e.message || "MySQL query failed.";

  switch (e.code) {
    case "ECONNREFUSED":
      return "Connection refused. Check that your MySQL server is running and the host/port are correct.";
    case "ENOTFOUND":
      return "Host not found. Verify the MySQL hostname or IP address.";
    case "ETIMEDOUT":
      return "Connection timed out. Check firewall rules, port 3306 access, or SSL settings.";
    case "ER_ACCESS_DENIED_ERROR":
    case "ER_ACCESS_DENIED_NO_PASSWORD_ERROR":
      return "Access denied. Check your MySQL username and password.";
    case "ER_BAD_DB_ERROR":
      return `${msg} Leave the Database field blank if you want to connect first and create it.`;
    default:
      return msg;
  }
}

async function openMysqlConnection(
  config: MysqlConnectionInput,
  overrideDatabase?: string | null
): Promise<mysql.Connection> {
  const db =
    overrideDatabase !== undefined
      ? overrideDatabase || undefined
      : config.database?.trim() || undefined;

  return mysql.createConnection({
    host: config.host.trim() || "127.0.0.1",
    port: Number(config.port) || 3306,
    user: config.user.trim(),
    password: config.password ?? "",
    database: db,
    connectTimeout: 8000,
    decimalNumbers: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
  });
}

function serializeValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === "bigint") return val.toString();
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? String(val) : val.toISOString();
  }
  if (Buffer.isBuffer(val)) {
    return val.length <= 64
      ? `0x${val.toString("hex")}`
      : `0x${val.subarray(0, 64).toString("hex")}… (${val.length} bytes)`;
  }
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

export async function testMysqlConnection(
  config: MysqlConnectionInput
): Promise<{ version: string; databases: string[] }> {
  const conn = await openMysqlConnection(config);
  try {
    const [versionRows] = await conn.query<RowDataPacket[]>(
      "SELECT VERSION() AS version"
    );
    const version = String(versionRows[0]?.version ?? "MySQL");
    const databases = await fetchDatabasesOnConn(conn);
    return { version, databases };
  } finally {
    await conn.end().catch(() => {});
  }
}

async function fetchDatabasesOnConn(conn: mysql.Connection): Promise<string[]> {
  const [rows] = await conn.query<RowDataPacket[]>("SHOW DATABASES");
  const all = rows
    .map((r) => String(Object.values(r)[0] ?? ""))
    .filter((name) => name.length > 0 && !SYSTEM_DATABASES.has(name.toLowerCase()));
  return all.sort((a, b) => a.localeCompare(b));
}

export async function getDatabaseSchema(
  config: MysqlConnectionInput,
  overrideDatabase?: string | null
): Promise<DatabaseSchema> {
  const activeDb =
    overrideDatabase !== undefined
      ? overrideDatabase?.trim() || null
      : config.database?.trim() || null;

  const conn = await openMysqlConnection(config, activeDb);
  try {
    const databases = await fetchDatabasesOnConn(conn);
    if (!activeDb) {
      return { database: null, databases, tables: [] };
    }

    const [tableRows] = await conn.query<RowDataPacket[]>(
      `SELECT TABLE_NAME, TABLE_ROWS
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE IN ('BASE TABLE', 'VIEW')
       ORDER BY TABLE_NAME`,
      [activeDb]
    );

    const [colRows] = await conn.query<RowDataPacket[]>(
      `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, COLUMN_DEFAULT, EXTRA
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [activeDb]
    );

    const [fkRows] = await conn.query<RowDataPacket[]>(
      `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [activeDb]
    );

    const colsByTable = new Map<string, ColumnSchema[]>();
    for (const row of colRows) {
      const tName = String(row.TABLE_NAME);
      const list = colsByTable.get(tName) ?? [];
      list.push({
        name: String(row.COLUMN_NAME),
        type: String(row.COLUMN_TYPE),
        nullable: String(row.IS_NULLABLE) === "YES",
        key: String(row.COLUMN_KEY ?? ""),
        defaultValue:
          row.COLUMN_DEFAULT === null || row.COLUMN_DEFAULT === undefined
            ? null
            : String(row.COLUMN_DEFAULT),
        extra: String(row.EXTRA ?? ""),
      });
      colsByTable.set(tName, list);
    }

    const fksByTable = new Map<string, ForeignKeySchema[]>();
    for (const row of fkRows) {
      const tName = String(row.TABLE_NAME);
      const list = fksByTable.get(tName) ?? [];
      list.push({
        column: String(row.COLUMN_NAME),
        referencedTable: String(row.REFERENCED_TABLE_NAME),
        referencedColumn: String(row.REFERENCED_COLUMN_NAME),
      });
      fksByTable.set(tName, list);
    }

    const tables: TableSchema[] = tableRows.map((row) => {
      const name = String(row.TABLE_NAME);
      const est =
        row.TABLE_ROWS !== null && row.TABLE_ROWS !== undefined
          ? Number(row.TABLE_ROWS)
          : null;
      return {
        name,
        rowEstimate: Number.isFinite(est) ? est : null,
        columns: colsByTable.get(name) ?? [],
        foreignKeys: fksByTable.get(name) ?? [],
      };
    });

    return {
      database: activeDb,
      databases,
      tables,
    };
  } finally {
    await conn.end().catch(() => {});
  }
}

export function formatSchemaForPrompt(schema: DatabaseSchema): string {
  const lines: string[] = [];
  lines.push(
    `Available user databases on server: ${
      schema.databases.length > 0 ? schema.databases.join(", ") : "(none yet)"
    }`
  );
  lines.push(
    `Currently selected database: ${
      schema.database ? `\`${schema.database}\`` : "(none selected)"
    }`
  );

  if (!schema.database) {
    lines.push(
      "Note: No database is currently selected. If the user asks to create tables or query data without specifying a database, either create a database first + USE it, or ask which database to use."
    );
    return lines.join("\n");
  }

  if (schema.tables.length === 0) {
    lines.push(`Database \`${schema.database}\` currently has 0 tables.`);
    return lines.join("\n");
  }

  lines.push(`\nSchema for \`${schema.database}\`:`);
  for (const table of schema.tables) {
    const rowHint =
      table.rowEstimate !== null ? ` (~${table.rowEstimate} rows)` : "";
    lines.push(`TABLE \`${table.name}\`${rowHint}:`);
    for (const col of table.columns) {
      const flags: string[] = [];
      if (col.key === "PRI") flags.push("PRIMARY KEY");
      else if (col.key === "UNI") flags.push("UNIQUE");
      if (!col.nullable) flags.push("NOT NULL");
      if (col.extra) flags.push(col.extra);
      if (col.defaultValue !== null) flags.push(`DEFAULT ${col.defaultValue}`);
      const suffix = flags.length > 0 ? ` [${flags.join(", ")}]` : "";
      lines.push(`  - ${col.name}: ${col.type}${suffix}`);
    }
    for (const fk of table.foreignKeys) {
      lines.push(
        `  - FK ${fk.column} -> ${fk.referencedTable}.${fk.referencedColumn}`
      );
    }
  }
  return lines.join("\n");
}

export async function executeStatements(
  config: MysqlConnectionInput,
  statements: Array<{ sql: string; summary?: string }>
): Promise<{
  results: StatementExecutionResult[];
  activeDatabase: string | null;
}> {
  let currentDb = config.database?.trim() || null;
  const conn = await openMysqlConnection(config, currentDb);
  const results: StatementExecutionResult[] = [];

  try {
    for (const item of statements) {
      const sql = item.sql.trim();
      if (!sql) continue;

      const classification = classifySqlStatement(sql);
      const dbDirective = extractTargetDatabase(sql);
      const start = performance.now();

      try {
        // Use query() instead of execute() so DDL statements (CREATE DATABASE, USE, CREATE TABLE, SHOW) run cleanly.
        const [rawResult, fields] = await conn.query<
          RowDataPacket[] | ResultSetHeader
        >(sql);
        const durationMs = Math.max(1, Math.round(performance.now() - start));

        let switchedDatabase: string | null = null;
        if (dbDirective.action === "use" && dbDirective.database) {
          currentDb = dbDirective.database;
          switchedDatabase = currentDb;
        } else if (dbDirective.action === "create" && dbDirective.database) {
          // Stay helpful: do not force-switch unless USE follows, OR if no DB was selected yet, auto-USE it!
          if (!currentDb) {
            await conn.query(`USE \`${dbDirective.database.replace(/`/g, "``")}\``);
            currentDb = dbDirective.database;
            switchedDatabase = currentDb;
          }
        } else if (
          dbDirective.action === "drop" &&
          dbDirective.database &&
          currentDb?.toLowerCase() === dbDirective.database.toLowerCase()
        ) {
          currentDb = null;
          switchedDatabase = "";
        }

        if (Array.isArray(rawResult)) {
          const truncated = rawResult.length > MAX_RETURNED_ROWS;
          const sliced = truncated
            ? rawResult.slice(0, MAX_RETURNED_ROWS)
            : rawResult;

          const columns =
            Array.isArray(fields) && fields.length > 0
              ? (fields as FieldPacket[]).map((f) => f.name)
              : sliced.length > 0
              ? Object.keys(sliced[0])
              : [];

          const rows = sliced.map((r) => {
            const serialized: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(r)) {
              serialized[k] = serializeValue(v);
            }
            return serialized;
          });

          results.push({
            sql,
            summary: item.summary,
            kind: classification.kind,
            success: true,
            durationMs,
            columns,
            rows,
            totalReturned: rawResult.length,
            truncated,
            switchedDatabase,
          });
        } else {
          const header = rawResult as ResultSetHeader;
          results.push({
            sql,
            summary: item.summary,
            kind: classification.kind,
            success: true,
            durationMs,
            affectedRows: header.affectedRows ?? 0,
            insertId:
              header.insertId && header.insertId !== 0 ? header.insertId : null,
            info: header.info || undefined,
            switchedDatabase,
          });
        }
      } catch (err) {
        const durationMs = Math.max(1, Math.round(performance.now() - start));
        results.push({
          sql,
          summary: item.summary,
          kind: classification.kind,
          success: false,
          durationMs,
          error: formatMysqlError(err),
        });
        // Stop executing remaining dependent statements if one fails
        break;
      }
    }

    return { results, activeDatabase: currentDb };
  } finally {
    await conn.end().catch(() => {});
  }
}

export interface ManageDataBrowseResult {
  table: TableSchema;
  columns: string[];
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

async function resolveVerifiedTableForConfig(
  config: MysqlConnectionInput,
  tableName: string
): Promise<TableSchema> {
  if (!config.database) {
    throw new Error("Please select an active database before managing records.");
  }
  const schema = await getDatabaseSchema(config);
  return resolveVerifiedTable(schema, tableName);
}

/**
 * Browse paginated, optionally filtered records from a schema-verified table.
 */
export async function listTableRecords(
  config: MysqlConnectionInput,
  options: {
    table: string;
    page?: number;
    pageSize?: number;
    search?: string;
  }
): Promise<ManageDataBrowseResult> {
  const verifiedTable = await resolveVerifiedTableForConfig(config, options.table);
  const initialBrowse = buildParameterizedBrowse({
    table: verifiedTable,
    page: options.page ?? 1,
    pageSize: options.pageSize ?? 20,
    search: options.search,
  });

  const conn = await openMysqlConnection(config);
  try {
    const [countRows] = await conn.query<RowDataPacket[]>(
      initialBrowse.countQuery.sql,
      initialBrowse.countQuery.params
    );
    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / initialBrowse.pageSize));
    const effectivePage = Math.min(initialBrowse.page, totalPages);

    const browse =
      effectivePage === initialBrowse.page
        ? initialBrowse
        : buildParameterizedBrowse({
            table: verifiedTable,
            page: effectivePage,
            pageSize: initialBrowse.pageSize,
            search: options.search,
          });

    const [rawRows] = await conn.query<RowDataPacket[]>(
      browse.dataQuery.sql,
      browse.dataQuery.params
    );

    const serializedRows = rawRows.map((row) => {
      const obj: Record<string, unknown> = {};
      for (const col of verifiedTable.columns) {
        obj[col.name] = serializeValue(row[col.name]);
      }
      return obj;
    });

    return {
      table: verifiedTable,
      columns: verifiedTable.columns.map((c) => c.name),
      rows: serializedRows,
      total,
      page: browse.page,
      pageSize: browse.pageSize,
      totalPages,
    };
  } catch (err) {
    throw new Error(formatManageDataError(err));
  } finally {
    await conn.end().catch(() => {});
  }
}

/**
 * Insert a single validated, parameterized record into a schema-verified table.
 */
export async function insertTableRecord(
  config: MysqlConnectionInput,
  options: {
    table: string;
    values: Record<string, unknown>;
  }
): Promise<{ insertId: number | null; affectedRows: number }> {
  const verifiedTable = await resolveVerifiedTableForConfig(config, options.table);
  const { sql, params } = buildParameterizedInsert(verifiedTable, options.values);

  const conn = await openMysqlConnection(config);
  try {
    const [result] = await conn.query<ResultSetHeader>(sql, params);
    return {
      insertId:
        typeof result.insertId === "number" && result.insertId > 0
          ? result.insertId
          : null,
      affectedRows: result.affectedRows,
    };
  } catch (err) {
    throw new Error(formatManageDataError(err));
  } finally {
    await conn.end().catch(() => {});
  }
}

/**
 * Update a single record identified by primary key using parameterized SQL.
 */
export async function updateTableRecord(
  config: MysqlConnectionInput,
  options: {
    table: string;
    primaryKey: Record<string, unknown>;
    updates: Record<string, unknown>;
  }
): Promise<{ affectedRows: number }> {
  const verifiedTable = await resolveVerifiedTableForConfig(config, options.table);
  const { sql, params } = buildParameterizedUpdate(
    verifiedTable,
    options.primaryKey,
    options.updates
  );

  const conn = await openMysqlConnection(config);
  try {
    const [result] = await conn.query<ResultSetHeader>(sql, params);
    if (result.affectedRows === 0) {
      throw new Error("Record not found or already deleted.");
    }
    return { affectedRows: result.affectedRows };
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === "Record not found or already deleted."
    ) {
      throw err;
    }
    throw new Error(formatManageDataError(err));
  } finally {
    await conn.end().catch(() => {});
  }
}

/**
 * Delete a single record identified by primary key using parameterized SQL.
 */
export async function deleteTableRecord(
  config: MysqlConnectionInput,
  options: {
    table: string;
    primaryKey: Record<string, unknown>;
  }
): Promise<{ affectedRows: number }> {
  const verifiedTable = await resolveVerifiedTableForConfig(config, options.table);
  const { sql, params } = buildParameterizedDelete(
    verifiedTable,
    options.primaryKey
  );

  const conn = await openMysqlConnection(config);
  try {
    const [result] = await conn.query<ResultSetHeader>(sql, params);
    if (result.affectedRows === 0) {
      throw new Error("Record not found or already deleted.");
    }
    return { affectedRows: result.affectedRows };
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === "Record not found or already deleted."
    ) {
      throw err;
    }
    throw new Error(formatManageDataError(err));
  } finally {
    await conn.end().catch(() => {});
  }
}
