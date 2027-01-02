import { describe, expect, it } from "vitest";
import { CONFIG_TEMPLATE, parseArgs, parseConfig, redactor } from "../../scripts/proba-vps/options";

describe("proba pornește doar cu adresa serverului și confirmarea explicită", () => {
  const ok = ["--server", "https://magazin.exemplu.test", "--instalare-de-proba"];

  it("cu amândouă: pornește", () => {
    const parsed = parseArgs(ok);
    expect(parsed).toMatchObject({ kind: "run", server: "https://magazin.exemplu.test" });
  });

  it("adresa se normalizează la origine", () => {
    expect(
      parseArgs(["--server", "https://Magazin.exemplu.test/x?y=1", "--instalare-de-proba"]),
    ).toMatchObject({ server: "https://magazin.exemplu.test" });
  });

  it.each([
    [[] as string[]],
    [["--instalare-de-proba"]],
    [["--server", "https://magazin.exemplu.test"]],
    [["--server", "nu-e-adresa", "--instalare-de-proba"]],
    [["--server", "ftp://magazin.exemplu.test", "--instalare-de-proba"]],
    [["--server", "https://u:p@magazin.exemplu.test", "--instalare-de-proba"]],
    [[...ok, "--altceva"]],
  ])("refuză %j", (argv) => {
    expect(parseArgs(argv).kind).toBe("error");
  });

  it("«--init» scrie șablonul fără alte argumente", () => {
    expect(parseArgs(["--init"]).kind).toBe("init");
  });
});

describe("fișierul local cu datele de conectare", () => {
  const text = [
    "# comentariu",
    "EMAIL_PROBA=proba@exemplu.test",
    "CONT_EMAIL=cont@exemplu.test",
    'CONT_PAROLA="parola # cu=semne"',
  ].join("\r\n");

  it("citește cele trei valori", () => {
    expect(parseConfig(text)).toEqual({
      ok: true,
      config: {
        probeEmail: "proba@exemplu.test",
        accountEmail: "cont@exemplu.test",
        password: "parola # cu=semne",
        ignoreTls: false,
      },
    });
  });

  it("șablonul necompletat este refuzat, cu numele câmpurilor lipsă", () => {
    const result = parseConfig(CONFIG_TEMPLATE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems.join(" ")).toContain("EMAIL_PROBA");
      expect(result.problems.join(" ")).toContain("CONT_PAROLA");
    }
  });

  it("adresa de email greșită este refuzată fără să o repete", () => {
    const result = parseConfig(text.replace("proba@exemplu.test", "gresit"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join(" ")).not.toContain("gresit");
  });

  it("datele de conectare nu ajung în texte", () => {
    const redact = redactor(["parola-lunga-1", "cont@exemplu.test", ""]);
    expect(redact("intră cu cont@exemplu.test și parola-lunga-1, Parola-Lunga-1")).toBe(
      "intră cu «ascuns» și «ascuns», «ascuns»",
    );
  });
});
