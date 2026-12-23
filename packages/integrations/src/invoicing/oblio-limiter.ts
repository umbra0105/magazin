import type { ApiRateBucket, ApiRateLimiter } from "@ecom/shared";

/** Limitele din documentația Oblio: cereri care generează documente, respectiv orice altă cerere. */
export const OBLIO_LIMITS: Readonly<Record<ApiRateBucket, { max: number; windowMs: number }>> = {
  documents: { max: 30, windowMs: 100_000 },
  other: { max: 30, windowMs: 10_000 },
};

/**
 * Limitator în memorie, cu fereastră glisantă. Ține evidența doar în procesul curent: în aplicație se folosește cel din Redis
 * (`RedisOblioLimiter` din `@ecom/core`), comun aplicației și lucrătorului.
 */
export function createMemoryOblioLimiter(now: () => number = Date.now): ApiRateLimiter {
  const sent = new Map<string, number[]>();
  return {
    async take(account, bucket) {
      const { max, windowMs } = OBLIO_LIMITS[bucket];
      const key = `${account}:${bucket}`;
      const at = now();
      const recent = (sent.get(key) ?? []).filter((t) => t > at - windowMs);
      if (recent.length >= max) {
        sent.set(key, recent);
        return (recent[0] as number) + windowMs - at;
      }
      recent.push(at);
      sent.set(key, recent);
      return 0;
    },
  };
}
