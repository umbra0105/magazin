import { randomBytes } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RedisOblioLimiter } from "./oblio-limiter";

const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379/1";
const prefix = `ecom:test:oblio:${randomBytes(4).toString("hex")}`;
let redis: Redis;

beforeAll(() => {
  redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 1 });
});

afterAll(async () => {
  const keys = await redis.keys(`${prefix}:*`);
  if (keys.length) await redis.del(...keys);
  redis.disconnect();
});

describe("limitatorul de apeluri Oblio (Redis real)", () => {
  it("limita e comună aplicației și lucrătorului, separată pe cont și pe fel", async () => {
    let clock = 1_000_000;
    const web = new RedisOblioLimiter(redis, () => clock, prefix);
    const worker = new RedisOblioLimiter(redis, () => clock, prefix);
    const taken = await Promise.all(
      Array.from({ length: 40 }, (_, i) => (i % 2 ? web : worker).take("cont-a", "documents")),
    );
    expect(taken.filter((wait) => wait === 0)).toHaveLength(30);
    expect(taken.filter((wait) => wait === 100_000)).toHaveLength(10);
    expect(await web.take("cont-a", "other")).toBe(0);
    expect(await web.take("cont-b", "documents")).toBe(0);
    clock += 100_000;
    expect(await worker.take("cont-a", "documents")).toBe(0);
  });

  it("cu Redis picat numără în memorie, nu blochează facturarea", async () => {
    const limiter = new RedisOblioLimiter(
      { eval: () => Promise.reject(new Error("redis picat")) },
      () => 0,
      prefix,
    );
    for (let i = 0; i < 30; i += 1) expect(await limiter.take("a", "documents")).toBe(0);
    expect(await limiter.take("a", "documents")).toBe(100_000);
  });
});
