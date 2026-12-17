import { afterEach, describe, expect, it, vi } from "vitest";
import { send, upload } from "./send";

const SECRET = "cod-secret-0123456789-abcdefghij";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cererile asistentului", () => {
  const capture = () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json({ ok: true });
    });
    return calls;
  };

  it("codul și parola pleacă doar în corpul unui POST: nici în adresă, nici în antete", async () => {
    const calls = capture();
    await send("code", { code: SECRET });
    await send("finalize", { password: SECRET });
    for (const { url, init } of calls) {
      expect(url).toMatch(/^\/api\/install\/[a-z-]+$/);
      expect(init.method).toBe("POST");
      expect(JSON.stringify(init.headers)).not.toContain(SECRET);
      expect(String(init.body)).toContain(SECRET);
    }
    expect(calls).toHaveLength(2);
  });

  it("fișierul pleacă în corp, cu numele codat în antet", async () => {
    const calls = capture();
    await upload(new File(["x"], "siglă.png"));
    expect(calls[0]?.url).toBe("/api/install/upload");
    expect(calls[0]?.init.headers).toEqual({ "x-file-name": "sigl%C4%83.png" });
  });
});
