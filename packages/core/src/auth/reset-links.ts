import { createHash } from "node:crypto";
import type { AuthSecondaryStorage } from "./redis-storage";

/**
 * Un singur link de resetare a parolei e bun pentru un cont: ultimul cerut. Better Auth păstrează fiecare token până expiră,
 * deci aici se ține minte amprenta ultimului (niciodată tokenul), cât trăiește el. După resetare nu mai rămâne niciunul bun.
 * Fără înregistrare (link emis înainte de regulă), decide Better Auth.
 */
const key = (userId: string) => `reset-latest:${userId}`;
const fingerprint = (token: string) => createHash("sha256").update(token).digest("base64url");
const NONE = "none";

export function createResetLinks(storage: AuthSecondaryStorage, ttlSeconds: number) {
  return {
    issued: (userId: string, token: string) =>
      storage.set(key(userId), fingerprint(token), ttlSeconds),
    used: (userId: string) => storage.set(key(userId), NONE, ttlSeconds),
    async isReplaced(userId: string, token: string): Promise<boolean> {
      const latest = await storage.get(key(userId));
      return latest !== null && latest !== fingerprint(token);
    },
  };
}
