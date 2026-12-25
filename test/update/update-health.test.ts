/**
 * `update.sh` întreabă de sănătate din interiorul containerului aplicației: pe portul pe care ascultă aplicația (`PORT`,
 * 3000 în imagine). Cu portul scris fix, o instalare care ascultă pe alt port (stiva de probă, 8080) era socotită bolnavă
 * și nu se actualiza niciodată. Testul rulează chiar comanda din script, spre un server local.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { read } from "../support/repo-files";

const healthScript = (): string => {
  const found = /health_json\(\) \{\n[^\n]*?node -e "([^"]+)"/.exec(read("scripts/update.sh"));
  expect(found, "health_json din update.sh").not.toBeNull();
  return found![1]!;
};

const run = (env: NodeJS.ProcessEnv): Promise<string> =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, ["-e", healthScript()], { env });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.on("close", () => resolve(out));
  });

describe("update.sh: verificarea de sănătate", () => {
  it("folosește portul aplicației (`PORT`)", async () => {
    const server = createServer((request, response) => {
      response.end(request.url === "/api/health" ? '{"status":"ok","version":"9.9.9"}' : "alt");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = String((server.address() as AddressInfo).port);
      expect(await run({ ...process.env, PORT: port })).toContain('"version":"9.9.9"');
    } finally {
      server.close();
    }
  }, 30_000);

  it("imaginea aplicației anunță portul 3000, cel folosit în producție", () => {
    expect(read("Dockerfile")).toMatch(/^ENV PORT=3000$/m);
    expect(healthScript()).toContain("3000");
  });
});
