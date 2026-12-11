import type {
  AiConfig,
  ChartConfig,
  ChartType,
  DataInsights,
  EnvAiStatus,
  StatementExecutionResult,
} from "@/types";
import { splitSqlStatements } from "@/lib/sql-safety";
import {
  buildEmptyResultInsights,
  computeDatasetProfile,
  parseInsightsJsonResponse,
} from "@/lib/insights-utils";

export interface LlmSqlOutput {
  reply: string;
  statements: Array<{
    sql: string;
    summary: string;
  }>;
  chart?: ChartConfig;
}

export interface ChatTurnInput {
  role: "user" | "assistant";
  content: string;
}

export function getEnvAiStatus(): EnvAiStatus {
  return {
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    ollama: Boolean(process.env.OLLAMA_BASE_URL?.trim()),
  };
}

function buildSystemPrompt(schemaText: string): string {
  return `You are QueryX, a precise and helpful MySQL assistant.
Convert the user's natural language request into accurate, idiomatic MySQL SQL statements using the live database context below.

LIVE DATABASE CONTEXT:
${schemaText}

RULES:
1. Return ONLY a valid JSON object matching this exact shape (no markdown outside JSON):
   {
     "reply": "A concise 1-3 sentence explanation in plain English.",
     "statements": [
       { "sql": "SELECT ...", "summary": "Short 3-7 word label" }
     ]
   }
2. Each entry in "statements" MUST be a single valid MySQL statement (do not combine multiple unrelated statements into one string).
3. Support the full lifecycle naturally:
   - Creating a database: emit "CREATE DATABASE IF NOT EXISTS \`name\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" AND emit "USE \`name\`;" as the next statement so subsequent commands operate inside the new database (unless the user explicitly says not to switch).
   - Creating tables: use clean MySQL types (INT AUTO_INCREMENT PRIMARY KEY, VARCHAR(255), DECIMAL(10,2), TEXT, BOOLEAN, DATETIME/TIMESTAMP DEFAULT CURRENT_TIMESTAMP) and proper FOREIGN KEY constraints where implied.
   - Editing data or schema: INSERT INTO, UPDATE ... WHERE, DELETE ... WHERE, ALTER TABLE ...
   - Retrieving data: SELECT with clear column aliases, joins, aggregations, and sensible ordering. For open-ended browse queries, include a reasonable LIMIT (e.g. LIMIT 100) unless the user asks for everything or an aggregate.
   - Charts & visualizations: QueryX automatically renders graphical bar and pie charts from query results when requested (do NOT say you cannot generate charts). ONLY include the "chart" object when the user's CURRENT message explicitly requests a chart, graph, plot, or visualization (never carry over a chart from a previous turn unless requested again). When requested, write a clean aggregated SELECT query returning the category column (e.g., address) and numeric metric column (e.g., COUNT(*) AS student_count), and optionally include a "chart" object at the top level of the JSON:
     "chart": {
       "type": "bar | pie",
       "title": "Concise chart title",
       "xAxisKey": "exact_category_column_alias",
       "yAxisKey": "exact_numeric_column_alias",
       "xAxisLabel": "Readable X-axis label",
       "yAxisLabel": "Readable Y-axis label"
     }
     Set "type" to "pie" when the user asks for a pie or donut chart, and "bar" otherwise.
   - Conversational follow-ups: Prior turns in the conversation may include previous user questions, generated SQL, and returned result previews/insights. When the user asks a follow-up question referencing earlier turns (e.g., "those students", "that year", "the highest one", "show only them", "now group them by blood group", "compare the results with the previous year"), resolve those references accurately from the conversation context and generate a valid MySQL query against the LIVE DATABASE CONTEXT (for example, adding the relevant WHERE filter, ORDER BY ... DESC LIMIT 1, updated GROUP BY, or period comparison).
4. Use ONLY databases, tables, and columns that exist in the LIVE DATABASE CONTEXT (or that you are creating earlier in the same "statements" array).
5. If the user asks a pure question about the schema, or refers to prior context that is missing or ambiguous in the current conversation, set "statements": [] and ask a concise clarifying question in "reply".
6. Keep "reply" crisp, direct, and free of filler.`;
}

function parseLlmJsonResponse(rawText: string): LlmSqlOutput {
  let cleaned = rawText.trim();

  // Strip ```json ... ``` fences if present
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Fallback: locate outermost { ... }
  if (!cleaned.startsWith("{")) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  const parsed = JSON.parse(cleaned) as {
    reply?: unknown;
    statements?: unknown;
    chart?: unknown;
  };

  const reply =
    typeof parsed.reply === "string" && parsed.reply.trim().length > 0
      ? parsed.reply.trim()
      : "Prepared SQL for your request.";

  const normalizedStatements: Array<{ sql: string; summary: string }> = [];
  if (Array.isArray(parsed.statements)) {
    for (const item of parsed.statements) {
      if (!item || typeof item !== "object") continue;
      const obj = item as { sql?: unknown; summary?: unknown };
      if (typeof obj.sql !== "string" || obj.sql.trim().length === 0) continue;

      const summary =
        typeof obj.summary === "string" && obj.summary.trim().length > 0
          ? obj.summary.trim()
          : "SQL Statement";

      // Ensure each element is one statement even if the model combined multiple with ;
      const split = splitSqlStatements(obj.sql);
      if (split.length <= 1) {
        normalizedStatements.push({ sql: obj.sql.trim(), summary });
      } else {
        for (const s of split) {
          normalizedStatements.push({ sql: s, summary });
        }
      }
    }
  }

  let chart: ChartConfig | undefined;
  if (parsed.chart && typeof parsed.chart === "object") {
    const rawChart = parsed.chart as Record<string, unknown>;
    const rawType =
      typeof rawChart.type === "string"
        ? rawChart.type.trim().toLowerCase()
        : "bar";
    const type: ChartType =
      rawType === "bar" || rawType === "pie" || rawType === "line"
        ? rawType
        : "bar";
    chart = {
      type,
      title:
        typeof rawChart.title === "string" && rawChart.title.trim()
          ? rawChart.title.trim()
          : undefined,
      xAxisKey:
        typeof rawChart.xAxisKey === "string" && rawChart.xAxisKey.trim()
          ? rawChart.xAxisKey.trim()
          : undefined,
      yAxisKey:
        typeof rawChart.yAxisKey === "string" && rawChart.yAxisKey.trim()
          ? rawChart.yAxisKey.trim()
          : undefined,
      xAxisLabel:
        typeof rawChart.xAxisLabel === "string" && rawChart.xAxisLabel.trim()
          ? rawChart.xAxisLabel.trim()
          : undefined,
      yAxisLabel:
        typeof rawChart.yAxisLabel === "string" && rawChart.yAxisLabel.trim()
          ? rawChart.yAxisLabel.trim()
          : undefined,
    };
  }

  return { reply, statements: normalizedStatements, chart };
}

function resolveApiKey(aiConfig: AiConfig): string {
  const userKey = aiConfig.apiKey?.trim();
  if (userKey) return userKey;

  switch (aiConfig.provider) {
    case "openai":
      return process.env.OPENAI_API_KEY?.trim() || "";
    case "gemini":
      return process.env.GEMINI_API_KEY?.trim() || "";
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY?.trim() || "";
    case "ollama":
      return "ollama";
    case "custom":
      return process.env.OPENAI_API_KEY?.trim() || "";
  }
}

async function callAiProvider(params: {
  systemPrompt: string;
  history?: ChatTurnInput[];
  prompt: string;
  aiConfig: AiConfig;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const {
    systemPrompt,
    history = [],
    prompt,
    aiConfig,
    temperature = 0.1,
    maxTokens = 2048,
  } = params;
  const apiKey = resolveApiKey(aiConfig);
  const trimmedHistory = history.slice(-10);

  if (aiConfig.provider === "gemini") {
    if (!apiKey) {
      throw new Error(
        "Missing Gemini API key. Add it in AI Settings or set GEMINI_API_KEY in .env.local."
      );
    }
    const model = aiConfig.model.trim() || "gemini-2.5-flash";
    const rawContents = [
      ...trimmedHistory
        .filter((m) => m.content.trim().length > 0)
        .map((m) => ({
          role: (m.role === "assistant" ? "model" : "user") as "user" | "model",
          text: m.content,
        })),
      { role: "user" as const, text: prompt },
    ];

    // Ensure Gemini contents start with 'user' and alternate cleanly without empty/duplicate consecutive roles
    const contents: Array<{
      role: "user" | "model";
      parts: Array<{ text: string }>;
    }> = [];
    for (const item of rawContents) {
      if (contents.length === 0 && item.role !== "user") continue;
      const last = contents[contents.length - 1];
      if (last && last.role === item.role) {
        last.parts.push({ text: item.text });
      } else {
        contents.push({ role: item.role, parts: [{ text: item.text }] });
      }
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Gemini error (${res.status}): ${errBody || res.statusText}`
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("") ?? "";
    if (!text) {
      throw new Error("Gemini returned an empty response.");
    }
    return text;
  }

  if (aiConfig.provider === "anthropic") {
    if (!apiKey) {
      throw new Error(
        "Missing Anthropic API key. Add it in AI Settings or set ANTHROPIC_API_KEY in .env.local."
      );
    }
    const model = aiConfig.model.trim() || "claude-sonnet-4-20250514";
    const messages = [
      ...trimmedHistory.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user" as const, content: prompt },
    ];

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Anthropic error (${res.status}): ${errBody || res.statusText}`
      );
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text =
      data.content
        ?.filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("") ?? "";
    if (!text) {
      throw new Error("Anthropic returned an empty response.");
    }
    return text;
  }

  // OpenAI, Ollama, or Custom OpenAI-compatible
  const isOllama = aiConfig.provider === "ollama";
  if (!isOllama && !apiKey) {
    throw new Error(
      `Missing API key for ${aiConfig.provider}. Open AI Settings to add your key (or use local Ollama with no key).`
    );
  }

  const baseUrl = (
    aiConfig.baseUrl?.trim() ||
    (isOllama
      ? process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434/v1"
      : "https://api.openai.com/v1")
  ).replace(/\/+$/, "");

  const model =
    aiConfig.model.trim() || (isOllama ? "qwen2.5-coder:7b" : "gpt-4o-mini");

  const messages = [
    { role: "system", content: systemPrompt },
    ...trimmedHistory.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: prompt },
  ];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature,
  };
  if (aiConfig.provider === "openai") {
    body.response_format = { type: "json_object" };
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(
      `${aiConfig.provider} error (${res.status}): ${errBody || res.statusText}`
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text) {
    throw new Error("AI model returned an empty response.");
  }
  return text;
}

export async function generateSqlFromPrompt(params: {
  prompt: string;
  history: ChatTurnInput[];
  schemaText: string;
  aiConfig: AiConfig;
}): Promise<LlmSqlOutput> {
  const { prompt, history, schemaText, aiConfig } = params;
  const text = await callAiProvider({
    systemPrompt: buildSystemPrompt(schemaText),
    history,
    prompt,
    aiConfig,
    temperature: 0.1,
  });
  return parseLlmJsonResponse(text);
}

function buildInsightsSystemPrompt(): string {
  return `You are QueryX Data Insights, a strictly factual SQL data analyst.
Analyze the provided SQL query, verified column statistics, and returned rows, then return ONLY a valid JSON object matching this exact shape (no markdown outside JSON):
{
  "summary": "A concise 1-2 sentence overview of the actual returned query results.",
  "keyFindings": [
    { "label": "Short metric label", "value": "Exact formatted value", "detail": "Optional short context" }
  ],
  "observations": [
    "2 to 3 concise, interesting, data-backed observations."
  ]
}

STRICT GROUNDING RULES:
1. Base EVERY number, total, sum, average, percentage, minimum, maximum, category name, and date range STRICTLY on the VERIFIED DATASET PROFILE and SAMPLE ROWS provided.
2. NEVER invent values, extrapolate unseen records, or guess causes outside the returned data.
3. Prefer verified aggregate statistics from VERIFIED DATASET PROFILE:
   - Include total rows (and note if truncated preview).
   - For numeric non-ID columns: highlight totals/sums, averages, and highest/lowest values (with their category label when provided).
   - For categorical/grouped distributions: highlight dominant categories, comparisons, and exact percentages/shares when meaningful.
   - For date columns: highlight the earliest-to-latest date span and distinct dates.
   - For text-only or metadata results (e.g., SHOW TABLES, DESCRIBE, lists): summarize distinct values, common patterns, and completeness/nulls.
4. Keep "keyFindings" to 3-5 concise cards and "observations" to 2-3 clear sentences.`;
}

/**
 * Generate strictly data-grounded AI insights for a successful tabular SQL query result.
 */
export async function generateInsightsFromResult(params: {
  result: StatementExecutionResult;
  userPrompt?: string;
  aiConfig: AiConfig;
}): Promise<DataInsights> {
  const { result, userPrompt, aiConfig } = params;
  const rows = result.rows ?? [];
  if (rows.length === 0) {
    return buildEmptyResultInsights(result.sql);
  }

  const profile = computeDatasetProfile(result);
  const promptPayload = {
    userQuestion: userPrompt?.trim() || undefined,
    sql: result.sql,
    durationMs: result.durationMs,
    verifiedProfile: {
      rowCount: profile.rowCount,
      totalReturned: profile.totalReturned,
      truncatedPreview: profile.truncated,
      columns: profile.columns,
      columnStats: profile.columnStats,
    },
    sampleRows: profile.sampleRows,
  };

  const text = await callAiProvider({
    systemPrompt: buildInsightsSystemPrompt(),
    prompt: `Analyze this SQL result strictly using the verified statistics and sample rows:\n${JSON.stringify(
      promptPayload
    )}`,
    aiConfig,
    temperature: 0.1,
    maxTokens: 1200,
  });

  return parseInsightsJsonResponse(text);
}

export interface AiValidationResult {
  valid: boolean;
  message: string;
}

/**
 * Validate an AI provider configuration (key presence, base URL format, and
 * lightweight provider endpoint check where supported) without exposing credentials.
 */
export async function validateAiConfig(
  aiConfig: AiConfig
): Promise<AiValidationResult> {
  const model = aiConfig.model?.trim();
  if (!model) {
    return { valid: false, message: "Please enter a model identifier." };
  }

  const apiKey = resolveApiKey(aiConfig);
  const isOllama = aiConfig.provider === "ollama";

  if (!isOllama && !apiKey) {
    return {
      valid: false,
      message: `No API key configured for ${aiConfig.provider}. Enter a key or configure it in .env.local.`,
    };
  }

  if (aiConfig.provider === "gemini") {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}?key=${encodeURIComponent(apiKey)}`,
        { method: "GET", signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) {
        return {
          valid: false,
          message:
            res.status === 404
              ? `Gemini model "${model}" was not found.`
              : `Gemini validation failed (HTTP ${res.status}). Check your API key and model.`,
        };
      }
      return {
        valid: true,
        message: `Gemini configuration verified for model "${model}".`,
      };
    } catch {
      return {
        valid: false,
        message: "Could not reach Gemini API to validate configuration.",
      };
    }
  }

  if (aiConfig.provider === "anthropic") {
    try {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        method: "GET",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        return {
          valid: false,
          message: `Anthropic validation failed (HTTP ${res.status}). Check your API key.`,
        };
      }
      return {
        valid: true,
        message: `Anthropic API key verified for model "${model}".`,
      };
    } catch {
      return {
        valid: false,
        message: "Could not reach Anthropic API to validate configuration.",
      };
    }
  }

  const rawBaseUrl = (
    aiConfig.baseUrl?.trim() ||
    (isOllama
      ? process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434/v1"
      : "https://api.openai.com/v1")
  ).replace(/\/+$/, "");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawBaseUrl);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Invalid protocol");
    }
  } catch {
    return {
      valid: false,
      message: "Base URL must be a valid http:// or https:// URL.",
    };
  }

  try {
    const headers: Record<string, string> = {};
    if (apiKey && !isOllama) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const res = await fetch(`${parsedUrl.toString().replace(/\/+$/, "")}/models`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return {
        valid: false,
        message: `${aiConfig.provider} validation failed (HTTP ${res.status}). Check your endpoint and credentials.`,
      };
    }
    return {
      valid: true,
      message: `${
        isOllama ? "Ollama endpoint" : `${aiConfig.provider} configuration`
      } reachable for model "${model}".`,
    };
  } catch {
    return {
      valid: false,
      message: isOllama
        ? `Could not reach Ollama at ${rawBaseUrl}. Make sure Ollama is running.`
        : `Could not reach ${aiConfig.provider} endpoint to validate configuration.`,
    };
  }
}
