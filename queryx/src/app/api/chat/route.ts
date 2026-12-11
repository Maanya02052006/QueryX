import { NextResponse } from "next/server";
import {
  getActiveConnectionFromCookie,
  setActiveConnectionCookie,
} from "@/lib/crypto";
import { generateSqlFromPrompt, type ChatTurnInput } from "@/lib/llm";
import {
  executeStatements,
  formatMysqlError,
  formatSchemaForPrompt,
  getDatabaseSchema,
  sanitizeConnection,
} from "@/lib/mysql";
import {
  classifySqlStatement,
  shouldRequireConfirmation,
} from "@/lib/sql-safety";
import { detectChartRequest, mergeChartConfigs } from "@/lib/chart-utils";
import type {
  AiConfig,
  GeneratedStatement,
  MysqlConnectionInput,
  SafetyMode,
} from "@/types";

export async function POST(request: Request) {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        {
          error:
            "No active MySQL connection. Click 'Connect MySQL' to connect first.",
        },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      prompt?: string;
      history?: ChatTurnInput[];
      aiConfig?: AiConfig;
      safetyMode?: SafetyMode;
    };

    const prompt = body.prompt?.trim();
    if (!prompt) {
      return NextResponse.json(
        { error: "Please enter a prompt." },
        { status: 400 }
      );
    }

    const aiConfig: AiConfig = body.aiConfig ?? {
      provider: "openai",
      model: "gpt-4o-mini",
    };
    const safetyMode: SafetyMode = body.safetyMode ?? "balanced";
    const history: ChatTurnInput[] = Array.isArray(body.history)
      ? body.history
      : [];

    const schema = await getDatabaseSchema(conn);
    const schemaText = formatSchemaForPrompt(schema);

    const generated = await generateSqlFromPrompt({
      prompt,
      history,
      schemaText,
      aiConfig,
    });

    const promptChart = detectChartRequest(prompt);
    const chart = promptChart
      ? mergeChartConfigs(generated.chart, promptChart)
      : undefined;

    const classifiedStatements: GeneratedStatement[] =
      generated.statements.map((item) => {
        const cls = classifySqlStatement(item.sql);
        const requiresConfirmation = shouldRequireConfirmation(cls, safetyMode);
        return {
          sql: item.sql,
          summary: item.summary,
          kind: cls.kind,
          requiresConfirmation,
          destructiveReason: cls.destructiveReason,
        };
      });

    if (classifiedStatements.length === 0) {
      return NextResponse.json({
        reply: generated.reply,
        statements: [],
        results: [],
        status: "info",
        connection: sanitizeConnection(conn),
        schema,
      });
    }

    const needsApproval = classifiedStatements.some(
      (s) => s.requiresConfirmation
    );

    if (needsApproval) {
      return NextResponse.json({
        reply: generated.reply,
        statements: classifiedStatements,
        results: [],
        chart,
        status: "pending_confirmation",
        connection: sanitizeConnection(conn),
        schema,
      });
    }

    // Execute right away
    const execOut = await executeStatements(conn, classifiedStatements);
    let updatedConn: MysqlConnectionInput = conn;
    const prevDb = conn.database?.trim() || null;

    if (execOut.activeDatabase !== prevDb) {
      updatedConn = {
        ...conn,
        database: execOut.activeDatabase || undefined,
      };
      await setActiveConnectionCookie(updatedConn);
    }

    const hasDdl = classifiedStatements.some(
      (s) =>
        s.kind === "ddl_database" ||
        s.kind === "ddl_use" ||
        s.kind === "ddl_table" ||
        s.kind === "destructive"
    );

    const nextSchema =
      hasDdl || execOut.activeDatabase !== prevDb
        ? await getDatabaseSchema(updatedConn)
        : schema;

    const anyFailed = execOut.results.some((r) => !r.success);

    return NextResponse.json({
      reply: generated.reply,
      statements: classifiedStatements,
      results: execOut.results,
      chart,
      status: anyFailed ? "error" : "executed",
      connection: sanitizeConnection(updatedConn),
      schema: nextSchema,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : formatMysqlError(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
