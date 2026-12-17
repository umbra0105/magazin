import { randomBytes, timingSafeEqual } from "node:crypto";
import type * as NodeCrypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { MemoryCounterStore } from "../auth/counter-store";
import { RateLimitedError } from "../auth/auth-guard";
import {
  INSTALL_CODE_MAX_PER_IP,
  INSTALL_CODE_MAX_TOTAL,
  INSTALL_SESSION_TTL_SECONDS,
  checkInstallCode,
  codeMatches,
  isCodeRequired,
  readInstallCode,
  sessionIssuedAt,
  signInstallSession,
} from "./code";

vi.mock("node:crypto", async (importOriginal) => {
  const real = await importOriginal<typeof NodeCrypto>();
  return { ...real, timingSafeEqual: vi.fn(real.timingSafeEqual) };
});

const APP_KEY = randomBytes(32).toString("base64");
const CODE = "cod-de-instalare-de-proba-0123456789";
const NOW = Date.UTC(2030, 0, 1);

describe("codul de instalare din mediu", () => {
  it("lipsă sau gol = absent; sub 24 de caractere = invalid; spațiile din margini nu contează", () => {
    expect(readInstallCode(undefined)).toEqual({ status: "absent" });
    expect(readInstallCode("")).toEqual({ status: "absent" });
    expect(readInstallCode("   ")).toEqual({ status: "absent" });
    expect(readInstallCode("x".repeat(23))).toEqual({ status: "invalid" });
    expect(readInstallCode(` ${CODE} `)).toEqual({ status: "ok", code: CODE });
  });

  it("în producție codul e obligatoriu chiar dacă lipsește; în dezvoltare doar dacă e pus", () => {
    expect(isCodeRequired({ status: "absent" }, true)).toBe(true);
    expect(isCodeRequired({ status: "invalid" }, true)).toBe(true);
    expect(isCodeRequired({ status: "absent" }, false)).toBe(false);
    expect(isCodeRequired({ status: "ok", code: CODE }, false)).toBe(true);
    expect(isCodeRequired({ status: "invalid" }, false)).toBe(true);
  });

  it("acceptă doar codul exact", () => {
    expect(codeMatches(CODE, CODE)).toBe(true);
    for (const given of ["", CODE.slice(0, -1), `${CODE}x`, CODE.toUpperCase(), "altceva"]) {
      expect(codeMatches(CODE, given), given).toBe(false);
    }
  });

  it("compară în timp constant (timingSafeEqual pe amprente de aceeași lungime)", () => {
    vi.mocked(timingSafeEqual).mockClear();
    codeMatches(CODE, "scurt");
    expect(timingSafeEqual).toHaveBeenCalledTimes(1);
    const [a, b] = vi.mocked(timingSafeEqual).mock.calls[0]!;
    expect(a.byteLength).toBe(32);
    expect(b.byteLength).toBe(32);
  });
});

describe("sesiunea asistentului", () => {
  const token = signInstallSession({ appKey: APP_KEY, code: CODE, now: NOW });

  it("un token proaspăt e valid și poartă momentul emiterii; codul nu apare în el", () => {
    expect(sessionIssuedAt(token, { appKey: APP_KEY, code: CODE, now: NOW })).toBe(NOW);
    expect(token).not.toContain(CODE);
    expect(token).not.toContain(APP_KEY);
  });

  it("expiră după durata scurtă", () => {
    const later = NOW + INSTALL_SESSION_TTL_SECONDS * 1000;
    expect(sessionIssuedAt(token, { appKey: APP_KEY, code: CODE, now: later - 1 })).toBe(NOW);
    expect(sessionIssuedAt(token, { appKey: APP_KEY, code: CODE, now: later })).toBeNull();
  });

  it("alt APP_KEY, alt cod, un token modificat sau lipsă = refuzat", () => {
    const other = randomBytes(32).toString("base64");
    expect(sessionIssuedAt(token, { appKey: other, code: CODE, now: NOW })).toBeNull();
    expect(sessionIssuedAt(token, { appKey: APP_KEY, code: `${CODE}2`, now: NOW })).toBeNull();
    const [issued, expires, mac] = token.split(".");
    const forged = `${issued}.${Number(expires) + 60_000}.${mac}`;
    expect(sessionIssuedAt(forged, { appKey: APP_KEY, code: CODE, now: NOW })).toBeNull();
    for (const bad of [undefined, "", "a.b.c", "1.2", `${token}x`]) {
      expect(sessionIssuedAt(bad, { appKey: APP_KEY, code: CODE, now: NOW })).toBeNull();
    }
  });
});

describe("limitarea încercărilor", () => {
  const attempt = (store: MemoryCounterStore, given: string, ip: string | null) =>
    checkInstallCode({ store, expected: CODE, given, ip });

  it(`după ${INSTALL_CODE_MAX_PER_IP} încercări greșite adresa e blocată, chiar și cu codul corect`, async () => {
    const store = new MemoryCounterStore(() => NOW);
    for (let i = 0; i < INSTALL_CODE_MAX_PER_IP; i++) {
      expect(await attempt(store, "gresit", "203.0.113.7")).toBe(false);
    }
    await expect(attempt(store, CODE, "203.0.113.7")).rejects.toBeInstanceOf(RateLimitedError);
    // altă adresă nu e afectată
    expect(await attempt(store, CODE, "203.0.113.8")).toBe(true);
  });

  it("un cod corect șterge încercările adresei", async () => {
    const store = new MemoryCounterStore(() => NOW);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < INSTALL_CODE_MAX_PER_IP - 1; i++) await attempt(store, "gresit", "::1");
      expect(await attempt(store, CODE, "::1")).toBe(true);
    }
  });

  it(`există și o limită globală (${INSTALL_CODE_MAX_TOTAL}), pe adrese diferite`, async () => {
    const store = new MemoryCounterStore(() => NOW);
    for (let i = 0; i < INSTALL_CODE_MAX_TOTAL; i++) {
      await attempt(store, "gresit", `198.51.100.${i}`);
    }
    await expect(attempt(store, CODE, "203.0.113.9")).rejects.toBeInstanceOf(RateLimitedError);
  });

  it("încercările simultane nu trec peste limită", async () => {
    const store = new MemoryCounterStore(() => NOW);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => attempt(store, "gresit", "203.0.113.7")),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(INSTALL_CODE_MAX_PER_IP);
  });
});
