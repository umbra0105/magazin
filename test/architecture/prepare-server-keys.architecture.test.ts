/**
 * Server primit cu parolă, fără cheie SSH (mini-faza `ghid-instalare`): utilizatorul `magazin` nu are parolă, deci fără o
 * cheie ar rămâne inaccesibil. `prepare-server.sh` cere cheia publică înainte de orice modificare și nu atinge SSH. Fluxul
 * întreg, ca root pe un Ubuntu gol, se probează pe serverul de probă (docs/package/PROBE.md).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { BASH } from "../update/update-harness";
import { read } from "../support/repo-files";

const temp = mkdtempSync(join(tmpdir(), "ecom-keys-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const script = read("scripts/prepare-server.sh");

/** Funcția din script, rulată singură în bash. */
function call(name: string, argument: string) {
  const body = new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?^\\}$`, "m").exec(script)?.[0];
  expect(body, name).toBeDefined();
  return spawnSync(BASH, ["-c", `set -euo pipefail\n${body}\n${name} "$1"`, "bash", argument], {
    encoding: "utf8",
    timeout: 60_000,
  });
}

const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExemplu+Cheie/De0Proba om@calculator";

describe("cheile care dau acces la un terminal", { timeout: 90_000 }, () => {
  it("ia cheile obișnuite, nu comentariile și nu cele legate de o comandă (cum pune uneori furnizorul la root)", () => {
    const file = join(temp, "authorized_keys");
    writeFileSync(
      file,
      [
        "# cheie veche: ssh-rsa AAAAB3Nza veche",
        `no-port-forwarding,command="echo 'conectează-te ca ubuntu'" ssh-rsa AAAAB3NzaC1yc2E provider`,
        `${KEY}\r`,
        'from="192.0.2.1" ecdsa-sha2-nistp256 AAAAE2VjZHNh altă',
        "",
      ].join("\n"),
    );
    const result = call("usable_keys", file.replaceAll("\\", "/"));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trimEnd().split("\n")).toEqual([
      KEY,
      'from="192.0.2.1" ecdsa-sha2-nistp256 AAAAE2VjZHNh altă',
    ]);
  });

  it("un fișier lipsă înseamnă «nicio cheie», nu o eroare", () => {
    const result = call("usable_keys", `${temp.replaceAll("\\", "/")}/nu-exista`);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("");
  });

  it.each([KEY, "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAB=="])("acceptă cheia publică «%s»", (key) => {
    expect(call("valid_public_key", key).status).toBe(0);
  });

  it.each([
    "-----BEGIN OPENSSH PRIVATE KEY-----",
    "ssh-ed25519",
    "parola mea",
    "AAAAC3NzaC1lZDI1NTE5AAAA",
    `command="x" ${KEY}`,
    "",
  ])("refuză «%s»", (key) => {
    expect(call("valid_public_key", key).status).not.toBe(0);
  });
});

describe("prepare-server.sh: cheia se cere înainte de orice modificare", () => {
  it("fără nicio cheie se oprește (sau o cere) înainte să instaleze ceva sau să creeze contul", () => {
    const check = script.indexOf('[ -z "$ROOT_KEYS" ] && [ -z "$OWN_KEYS" ] && [ -z "$PASTED" ]');
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(script.indexOf("apt-get update"));
    expect(check).toBeLessThan(script.indexOf("adduser"));
  });

  it("nu dă contului o parolă și nu schimbă configurația SSH", () => {
    expect(script).not.toMatch(/(^\s*|[|;&]\s*)(chpasswd|passwd|usermod\s+-p)\b/m);
    expect(script).not.toMatch(/(>|sed -i|tee)[^\n]*(sshd_config|\/etc\/ssh\/)/);
    expect(script).toContain("--disabled-password");
  });
});

describe("prepare-server.sh --ask-key", () => {
  it("cere cheia și când root are deja una (ieșirea din «magazin» îmi cere parolă)", () => {
    expect(script).toContain("--ask-key) ASK_KEY=1");
    expect(script).toContain('[ "$ASK_KEY" -eq 1 ]; } && [ -t 0 ]');
  });
});
