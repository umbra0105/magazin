/**
 * «www» (mini-faza `ghid-instalare`): la un magazin pus direct pe domeniu, `www.` trimite permanent la domeniu, cu calea și
 * parametrii, cu certificat propriu; la un magazin pus pe un subdomeniu nu se cere certificat pentru un `www.` inexistent.
 * Comportamentul Caddy real se probează pe o stivă de probă (docs/package/PROBE.md).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { BASH } from "../update/update-harness";
import { read, root } from "../support/repo-files";

const temp = mkdtempSync(join(tmpdir(), "ecom-www-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

let files = 0;
function install(domain: string, extra: string[] = []) {
  const env = join(temp, `${(files += 1)}.env`);
  const result = spawnSync(
    BASH,
    [
      join(root, "scripts/install.sh"),
      "--write-env-only",
      "--domain",
      domain,
      "--env-file",
      env,
      ...extra,
    ],
    { cwd: root, encoding: "utf8", timeout: 60_000 },
  );
  const text = existsSync(env) ? readFileSync(env, "utf8") : "";
  return { result, www: /^WWW_ADDRESS=(.*)$/m.exec(text)?.[1], written: text !== "" };
}

describe("install.sh: când se adaugă «www»", { timeout: 90_000 }, () => {
  it.each([
    ["exemplu.ro", "www.exemplu.ro"],
    ["exemplu.com.ro", "www.exemplu.com.ro"],
    ["exemplu.co.uk", "www.exemplu.co.uk"],
    ["exemplu.ro:8443", "www.exemplu.ro:8443"],
  ])("domeniul principal %s primește %s", (domain, www) => {
    const { result, www: value } = install(domain);
    expect(result.status, result.stderr).toBe(0);
    expect(value).toBe(www);
  });

  it.each(["magazin.exemplu.ro", "magazin.exemplu.com.ro", "a.b.exemplu.ro"])(
    "subdomeniul %s nu cere certificat pentru un www inexistent",
    (domain) => {
      const { result, www } = install(domain);
      expect(result.status, result.stderr).toBe(0);
      expect(www).toBe("");
    },
  );

  it("--no-www oprește redirecționarea, --www o cere pe un subdomeniu", () => {
    expect(install("exemplu.ro", ["--no-www"]).www).toBe("");
    expect(install("magazin.exemplu.ro", ["--www"]).www).toBe("www.magazin.exemplu.ro");
  });

  it("un domeniu scris cu «www.» e refuzat cu explicație, afară de cazul în care chiar îl vrei", () => {
    const refused = install("www.exemplu.ro");
    expect(refused.result.status).toBe(1);
    expect(refused.result.stderr).toContain("fără «www.»");
    expect(refused.written).toBe(false);
    const wanted = install("www.exemplu.ro", ["--no-www"]);
    expect(wanted.result.status, wanted.result.stderr).toBe(0);
    expect(wanted.www).toBe("");
  });
});

describe("Caddy: blocul «www»", () => {
  const caddyfile = read("docker/Caddyfile");
  const block =
    /^\{\$WWW_ADDRESS:http:\/\/www\.invalid\} \{\n([\s\S]*?)^\}/m.exec(caddyfile)?.[1] ?? "";

  it("redirecționează permanent la domeniu, cu calea și parametrii, fără jurnal de acces și fără proxy", () => {
    expect(block).toContain("redir https://{$SITE_ADDRESS}{uri} permanent");
    expect(block).not.toMatch(/^\s*(log|reverse_proxy)\b/m);
  });

  it("fără «www», blocul e pe un nume inexistent, doar http: nu cere certificat", () => {
    expect(read("docker/docker-compose.prod.yml")).toContain(
      "WWW_ADDRESS: ${WWW_ADDRESS:-http://www.invalid}",
    );
    expect(read("docker/env.production.example")).toMatch(/^WWW_ADDRESS=$/m);
  });
});
