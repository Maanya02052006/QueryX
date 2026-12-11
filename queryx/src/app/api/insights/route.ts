import { NextResponse } from "next/server";
import { getActiveConnectionFromCookie } from "@/lib/crypto";
import { generateInsightsFromResult } from "@/lib/llm";
import { buildEmptyResultInsights } from "@/lib/insights-utils";
import type { AiConfig, StatementExecutionResult } from "@/types";

export async function POST(request: Request) {
  try {
    const conn = await getActiveConnectionFromCookie();
    if (!conn) {
      return NextResponse.json(
        {
          error:
            "No active MySQL connection. Connect to MySQL to generate data insights.",
        },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      result?: StatementExecutionResult;
      userPrompt?: string;
      aiConfig?: AiConfig;
    };

    const result = body.result;
    if (!result || !result.success || !Array.isArray(result.rows)) {
      return NextResponse.json(
        { error: "A successful tabular SQL query result is required." },
        { status: 400 }
      );
    }

    if (result.rows.length === 0) {
      return NextResponse.json({
        ok: true,
        insights: buildEmptyResultInsights(result.sql),
      });
    }

    const aiConfig: AiConfig = body.aiConfig ?? {
      provider: "gemini",
      model: "gemini-2.5-flash",
    };

    const insights = await generateInsightsFromResult({
      result,
      userPrompt: body.userPrompt,
      aiConfig,
    });

    return NextResponse.json({ ok: true, insights });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to generate data insights right now.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
