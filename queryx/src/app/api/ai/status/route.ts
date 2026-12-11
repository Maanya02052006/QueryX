import { NextResponse, connection } from "next/server";
import { getEnvAiStatus, validateAiConfig } from "@/lib/llm";
import type { AiConfig } from "@/types";

export async function GET() {
  await connection();
  return NextResponse.json({
    envConfigured: getEnvAiStatus(),
  });
}

export async function POST(request: Request) {
  await connection();
  try {
    const body = (await request.json()) as { config?: AiConfig };
    if (!body?.config?.provider) {
      return NextResponse.json(
        { valid: false, message: "Invalid AI configuration payload." },
        { status: 400 }
      );
    }

    const result = await validateAiConfig(body.config);
    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch {
    return NextResponse.json(
      { valid: false, message: "Unable to validate AI configuration." },
      { status: 400 }
    );
  }
}
