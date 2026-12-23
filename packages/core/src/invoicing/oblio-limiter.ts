import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { ApiRateBucket, ApiRateLimiter } from "@ecom/shared";
import { OBLIO_LIMITS, createMemoryOblioLimiter } from "@ecom/integrations";

/** Fereastră glisantă într-un ZSET: 0 = cererea pleacă (și e numărată); altfel milisecundele până la primul loc liber. */
const TAKE = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
  local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return tonumber(first[2]) + window - now
end
redis.call('ZADD', KEYS[1], now, ARGV[4])
redis.call('PEXPIRE', KEYS[1], window)
return 0`;

/**
 * Limitele de apeluri Oblio, comune aplicației și lucrătorului (cheia poartă doar amprenta contului). Dacă Redis nu răspunde,
 * se numără în memoria procesului: facturarea nu se oprește, iar Oblio poate refuza cu «prea multe cereri», sigur de reîncercat.
 */
export class RedisOblioLimiter implements ApiRateLimiter {
  private readonly fallback: ApiRateLimiter;

  constructor(
    private readonly redis: Pick<Redis, "eval">,
    private readonly now: () => number = Date.now,
    private readonly prefix = "ecom:oblio:calls",
  ) {
    this.fallback = createMemoryOblioLimiter(now);
  }

  async take(account: string, bucket: ApiRateBucket): Promise<number> {
    const { max, windowMs } = OBLIO_LIMITS[bucket];
    const at = this.now();
    try {
      const wait = await this.redis.eval(
        TAKE,
        1,
        `${this.prefix}:${account}:${bucket}`,
        at,
        windowMs,
        max,
        `${at}-${randomUUID()}`,
      );
      return Number(wait);
    } catch {
      return this.fallback.take(account, bucket);
    }
  }
}
