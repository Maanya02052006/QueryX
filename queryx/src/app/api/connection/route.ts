import { NextResponse } from "next/server";
import {
  clearActiveConnectionCookie,
  getActiveConnectionFromCookie,
  setActiveConnectionCookie,
} from "@/lib/crypto";
import {
  formatMysqlError,
  getDatabaseSchema,
  sanitizeConnection,
  testMysqlConnection,
} from "@/lib/mysql";
import type { MysqlConnectionInput } from "@/types";

export async function GET() {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json({ connected: false, connection: null, schema: null });
    }

    try {
      const schema = await getDatabaseSchema(conn);
      return NextResponse.json({
        connected: true,
        connection: sanitizeConnection(conn),
        schema,
      });
    } catch (err) {
      return NextResponse.json({
        connected: false,
        connection: sanitizeConnection(conn),
        schema: null,
        error: formatMysqlError(err),
      });
    }
  } catch (err) {
    return NextResponse.json(
      { connected: false, error: formatMysqlError(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<MysqlConnectionInput> & {
      testOnly?: boolean;
    };

    const host = (body.host ?? "").trim() || "127.0.0.1";
    const port = Number(body.port) || 3306;
    const user = (body.user ?? "").trim();
    const password = body.password ?? "";
    const database = (body.database ?? "").trim() || undefined;
    const ssl = Boolean(body.ssl);

    if (!user) {
      return NextResponse.json(
        { error: "MySQL username is required." },
        { status: 400 }
      );
    }

    const config: MysqlConnectionInput = {
      host,
      port,
      user,
      password,
      database,
      ssl,
    };

    const { version, databases } = await testMysqlConnection(config);

    if (body.testOnly) {
      return NextResponse.json({
        ok: true,
        version,
        databases,
        connection: sanitizeConnection(config),
      });
    }

    await setActiveConnectionCookie(config);
    const schema = await getDatabaseSchema(config);

    return NextResponse.json({
      ok: true,
      connected: true,
      version,
      connection: sanitizeConnection(config),
      schema,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatMysqlError(err) },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        { error: "No active MySQL connection. Please connect first." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as { database?: string | null };
    const nextDb = body.database?.trim() || undefined;
    const updated: MysqlConnectionInput = {
      ...conn,
      database: nextDb,
    };

    const schema = await getDatabaseSchema(updated);
    await setActiveConnectionCookie(updated);

    return NextResponse.json({
      ok: true,
      connection: sanitizeConnection(updated),
      schema,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatMysqlError(err) },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  await clearActiveConnectionCookie();
  return NextResponse.json({ ok: true, connected: false });
}
