import { createHmac, timingSafeEqual } from "crypto";

function getSigningSecret(): string {
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.ADMIN_PASSWORD ||
    process.env.R2_SECRET_ACCESS_KEY;
  if (!secret) {
    throw new Error("Server signing secret is not configured.");
  }
  return secret;
}

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function createUploadToken(entryId: string): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = `${entryId}.${exp}`;
  const sig = createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyUploadToken(entryId: string, token?: string | null): boolean {
  if (!token || !entryId) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const expStr = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) {
    return false;
  }

  const payload = `${entryId}.${expStr}`;
  const expectedHex = createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex");

  const a = Buffer.from(sigHex, "utf8");
  const b = Buffer.from(expectedHex, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
