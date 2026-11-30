import { describe, expect, it } from "vitest";
import { MemoryCounterStore } from "../auth/counter-store";
import { VoucherAttemptGuard } from "./voucher-attempts";

/** Limita de încercări de coduri de voucher (Faza 15c, D9): pe adresă IP și pe sesiune; se numără doar codurile greșite. */
const SETTINGS = { attemptWindowMinutes: 15, attemptsPerIp: 4, attemptsPerSession: 2 };

const guard = (now = () => 0) => new VoucherAttemptGuard(new MemoryCounterStore(now), SETTINGS);

describe("limita de încercări", () => {
  it("după N coduri greșite într-o sesiune, sesiunea e oprită; altă sesiune de pe același IP mai poate", async () => {
    const g = guard();
    expect(await g.allowed({ ip: "1.1.1.1", session: "a" })).toBe(true);
    await g.recordFailure({ ip: "1.1.1.1", session: "a" });
    expect(await g.allowed({ ip: "1.1.1.1", session: "a" })).toBe(true);
    await g.recordFailure({ ip: "1.1.1.1", session: "a" });
    expect(await g.allowed({ ip: "1.1.1.1", session: "a" })).toBe(false);
    expect(await g.allowed({ ip: "1.1.1.1", session: "b" })).toBe(true);
  });

  it("limita pe IP oprește și sesiunile noi (cookie șters)", async () => {
    const g = guard();
    for (const session of ["a", "b", "c", "d"]) {
      await g.recordFailure({ ip: "2.2.2.2", session });
    }
    expect(await g.allowed({ ip: "2.2.2.2", session: "nouă" })).toBe(false);
    expect(await g.allowed({ ip: "3.3.3.3", session: "nouă" })).toBe(true);
  });

  it("după fereastră se poate din nou", async () => {
    let clock = 0;
    const g = guard(() => clock);
    await g.recordFailure({ ip: "1.1.1.1", session: "a" });
    await g.recordFailure({ ip: "1.1.1.1", session: "a" });
    clock = 15 * 60_000 + 1;
    expect(await g.allowed({ ip: "1.1.1.1", session: "a" })).toBe(true);
  });

  it("fără IP cunoscut, limita pe IP e de zece ori mai largă, iar cea pe sesiune rămâne", async () => {
    const g = guard();
    for (let i = 0; i < 4; i += 1) await g.recordFailure({ ip: null, session: `s${i}` });
    expect(await g.allowed({ ip: null, session: "alta" })).toBe(true);
    await g.recordFailure({ ip: null, session: "alta" });
    await g.recordFailure({ ip: null, session: "alta" });
    expect(await g.allowed({ ip: null, session: "alta" })).toBe(false);
  });
});
