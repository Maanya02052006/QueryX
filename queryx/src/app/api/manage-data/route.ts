import { NextRequest, NextResponse } from "next/server";
import { getActiveConnectionFromCookie } from "@/lib/crypto";
import {
  deleteTableRecord,
  insertTableRecord,
  listTableRecords,
  updateTableRecord,
} from "@/lib/mysql";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function requireActiveDatabaseConnection() {
  const conn = await getActiveConnectionFromCookie();
  if (!conn) {
    return {
      errorResponse: NextResponse.json(
        { ok: false, error: "Not connected to MySQL. Please connect first." },
        { status: 401 }
      ),
    };
  }
  if (!conn.database || !conn.database.trim()) {
    return {
      errorResponse: NextResponse.json(
        {
          ok: false,
          error:
            "No active database selected. Please select a database first.",
        },
        { status: 400 }
      ),
    };
  }
  return { conn };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireActiveDatabaseConnection();
    if ("errorResponse" in auth) return auth.errorResponse;

    const { searchParams } = new URL(req.url);
    const table = searchParams.get("table")?.trim() ?? "";
    if (!table) {
      return NextResponse.json(
        { ok: false, error: "Table name is required." },
        { status: 400 }
      );
    }

    const page = Number(searchParams.get("page") ?? "1") || 1;
    const pageSize = Number(searchParams.get("pageSize") ?? "20") || 20;
    const search = searchParams.get("search") ?? "";

    const data = await listTableRecords(auth.conn, {
      table,
      page,
      pageSize,
      search,
    });

    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load table records.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireActiveDatabaseConnection();
    if ("errorResponse" in auth) return auth.errorResponse;

    const body: unknown = await req.json().catch(() => null);
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const table = typeof body.table === "string" ? body.table.trim() : "";
    if (!table) {
      return NextResponse.json(
        { ok: false, error: "Table name is required." },
        { status: 400 }
      );
    }

    if (!isPlainObject(body.values)) {
      return NextResponse.json(
        { ok: false, error: "Record values object is required." },
        { status: 400 }
      );
    }

    const result = await insertTableRecord(auth.conn, {
      table,
      values: body.values,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to insert record.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireActiveDatabaseConnection();
    if ("errorResponse" in auth) return auth.errorResponse;

    const body: unknown = await req.json().catch(() => null);
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const table = typeof body.table === "string" ? body.table.trim() : "";
    if (!table) {
      return NextResponse.json(
        { ok: false, error: "Table name is required." },
        { status: 400 }
      );
    }

    if (!isPlainObject(body.primaryKey)) {
      return NextResponse.json(
        { ok: false, error: "Primary key identifier is required." },
        { status: 400 }
      );
    }

    if (!isPlainObject(body.updates)) {
      return NextResponse.json(
        { ok: false, error: "Updated field values are required." },
        { status: 400 }
      );
    }

    const result = await updateTableRecord(auth.conn, {
      table,
      primaryKey: body.primaryKey,
      updates: body.updates,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update record.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireActiveDatabaseConnection();
    if ("errorResponse" in auth) return auth.errorResponse;

    const body: unknown = await req.json().catch(() => null);
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    if (body.confirmed !== true) {
      return NextResponse.json(
        {
          ok: false,
          error: "Explicit user confirmation is required before deleting a record.",
        },
        { status: 400 }
      );
    }

    const table = typeof body.table === "string" ? body.table.trim() : "";
    if (!table) {
      return NextResponse.json(
        { ok: false, error: "Table name is required." },
        { status: 400 }
      );
    }

    if (!isPlainObject(body.primaryKey)) {
      return NextResponse.json(
        { ok: false, error: "Primary key identifier is required." },
        { status: 400 }
      );
    }

    const result = await deleteTableRecord(auth.conn, {
      table,
      primaryKey: body.primaryKey,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete record.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
