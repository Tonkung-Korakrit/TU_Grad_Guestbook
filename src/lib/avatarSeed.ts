import { createHash } from "crypto";

export function hashAvatarSeed(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 12);
}

export function resolveEntryAuthorAvatarSeed(
  entryId: string,
  clientFingerprint?: string | null
): string {
  if (clientFingerprint && clientFingerprint !== "admin") {
    return hashAvatarSeed(clientFingerprint);
  }
  return entryId;
}
