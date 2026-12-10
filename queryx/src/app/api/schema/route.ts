import { NextResponse } from "next/server";
import { getActiveConnectionFromCookie } from "@/lib/crypto";
import { executeStatements, formatMysqlError, getDatabaseSchema } from "@/lib/mysql";

export async function GET() {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        { error: "Not connected to MySQL." },
        { status: 401 }
      );
    }
    const schema = await getDatabaseSchema(conn);
    return NextResponse.json({ ok: true, schema });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatMysqlError(err) },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        { error: "Not connected to MySQL." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as { table?: string; limit?: number };
    const table = body.table?.trim();
    if (!table || !conn.database) {
      return NextResponse.json(
        { error: "Active database and table name are required." },
        { status: 400 }
      );
    }

    const safeTable = table.replace(/`/g, "``");
    const limit = Math.min(Math.max(Number(body.limit) || 50, 1), 200);
    const { results } = await executeStatements(conn, [
      {
        sql: `SELECT * FROM \`${safeTable}\` LIMIT ${limit};`,
        summary: `Preview ${table}`,
      },
    ]);

    return NextResponse.json({ ok: true, result: results[0] });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatMysqlError(err) },
      { status: 400 }
    );
  }
}
