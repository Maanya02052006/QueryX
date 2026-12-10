import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { MysqlConnectionInput } from "@/types";

export const CONNECTION_COOKIE_NAME = "queryx_conn";

const globalForSecret = globalThis as typeof globalThis & {
  __queryxFallbackKey?: Buffer;
};

function getEncryptionKey(): Buffer {
  const envSecret = process.env.QUERYX_SESSION_SECRET;
  if (envSecret && envSecret.trim().length > 0) {
    return crypto.createHash("sha256").update(envSecret).digest();
  }

  if (process.env.NODE_ENV !== "production") {
    return crypto
      .createHash("sha256")
      .update(`queryx-dev-secret:${process.cwd()}`)
      .digest();
  }

  if (!globalForSecret.__queryxFallbackKey) {
    globalForSecret.__queryxFallbackKey = crypto.randomBytes(32);
  }
  return globalForSecret.__queryxFallbackKey;
}

export function encryptConnection(config: MysqlConnectionInput): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const payload = JSON.stringify(config);
  const encrypted = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptConnection(token: string): MysqlConnectionInput | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(decrypted) as MysqlConnectionInput;
    if (!parsed || typeof parsed.host !== "string" || typeof parsed.user !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getActiveConnectionFromCookie(): Promise<MysqlConnectionInput | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(CONNECTION_COOKIE_NAME)?.value;
  if (!raw) return null;
  return decryptConnection(raw);
}

export async function setActiveConnectionCookie(
  config: MysqlConnectionInput
): Promise<void> {
  const cookieStore = await cookies();
  const token = encryptConnection(config);
  cookieStore.set(CONNECTION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
}

export async function clearActiveConnectionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CONNECTION_COOKIE_NAME);
}
