import { NextResponse, connection } from "next/server";
import { getEnvAiStatus } from "@/lib/llm";

export async function GET() {
  await connection();
  return NextResponse.json({
    envConfigured: getEnvAiStatus(),
  });
}
