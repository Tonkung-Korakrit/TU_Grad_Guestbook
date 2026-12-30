import { createHash, createHmac, timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";

export const ADMIN_COOKIE_NAME = "grad_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function getSessionSecret(): string {
  const pwd = process.env.ADMIN_PASSWORD || "";
  const srv = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return `${pwd}:${srv}`;
}

export function verifyAdminPassword(provided?: string | null): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !provided) return false;
  return timingSafeEqual(sha256(provided), sha256(expected));
}

export function createAdminSessionToken(): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyAdminSessionToken(token?: string | null): boolean {
  if (!token || !process.env.ADMIN_PASSWORD) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const expStr = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const payload = `admin.${expStr}`;
  const expectedHex = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("hex");

  const a = Buffer.from(sigHex, "utf8");
  const b = Buffer.from(expectedHex, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isAdminRequestAuthorized(req: NextRequest): boolean {
  const cookieToken = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (verifyAdminSessionToken(cookieToken)) {
    return true;
  }
  const headerPwd = req.headers.get("x-admin-password");
  return verifyAdminPassword(headerPwd);
}
