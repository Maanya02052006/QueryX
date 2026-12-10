import { NextResponse } from "next/server";
import {
  getActiveConnectionFromCookie,
  setActiveConnectionCookie,
} from "@/lib/crypto";
import {
  executeStatements,
  formatMysqlError,
  getDatabaseSchema,
  sanitizeConnection,
} from "@/lib/mysql";
import { classifySqlStatement, splitSqlStatements } from "@/lib/sql-safety";
import type { GeneratedStatement, MysqlConnectionInput } from "@/types";

export async function POST(request: Request) {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        { error: "No active MySQL connection. Please connect first." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      statements?: Array<{ sql: string; summary?: string }>;
    };

    const incoming = Array.isArray(body.statements) ? body.statements : [];
    const normalized: Array<{ sql: string; summary?: string }> = [];

    for (const item of incoming) {
      if (!item || typeof item.sql !== "string") continue;
      const parts = splitSqlStatements(item.sql);
      if (parts.length <= 1) {
        if (item.sql.trim()) {
          normalized.push({ sql: item.sql.trim(), summary: item.summary });
        }
      } else {
        for (const part of parts) {
          normalized.push({ sql: part, summary: item.summary });
        }
      }
    }

    if (normalized.length === 0) {
      return NextResponse.json(
        { error: "No SQL statements provided." },
        { status: 400 }
      );
    }

    const classified: GeneratedStatement[] = normalized.map((item) => {
      const cls = classifySqlStatement(item.sql);
      return {
        sql: item.sql,
        summary: item.summary || "SQL Statement",
        kind: cls.kind,
        requiresConfirmation: false,
        destructiveReason: cls.destructiveReason,
      };
    });

    const execOut = await executeStatements(conn, normalized);
    let updatedConn: MysqlConnectionInput = conn;
    const prevDb = conn.database?.trim() || null;

    if (execOut.activeDatabase !== prevDb) {
      updatedConn = {
        ...conn,
        database: execOut.activeDatabase || undefined,
      };
      await setActiveConnectionCookie(updatedConn);
    }

    const schema = await getDatabaseSchema(updatedConn);
    const anyFailed = execOut.results.some((r) => !r.success);

    return NextResponse.json({
      ok: !anyFailed,
      statements: classified,
      results: execOut.results,
      status: anyFailed ? "error" : "executed",
      connection: sanitizeConnection(updatedConn),
      schema,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatMysqlError(err) },
      { status: 400 }
    );
  }
}
