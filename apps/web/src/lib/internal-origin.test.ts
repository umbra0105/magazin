import { describe, expect, it } from "vitest";
import { parseInternalOrigin, resolveSelfOrigin } from "./internal-origin";

describe("INTERNAL_APP_ORIGIN: validare strictă", () => {
  it("acceptă doar http, cu port, pe bucla locală sau pe numele unui serviciu din rețeaua internă", () => {
    for (const ok of [
      "http://127.0.0.1:3000",
      "http://localhost:3000",
      "http://[::1]:3000",
      "http://app:3000",
      "http://ecom-app:8080",
      "http://app:1",
      "http://app:65535",
    ]) {
      expect(parseInternalOrigin(ok), ok).toBe(ok);
    }
  });

  it("refuză https, adresele externe, IP-urile care nu sunt bucla locală, lipsa portului și orice altceva decât o origine", () => {
    for (const bad of [
      undefined,
      "",
      " ",
      "https://127.0.0.1:3000",
      "http://magazin.ro:3000",
      "http://magazin.ro",
      "http://app.exemplu.test:3000",
      "http://10.0.0.5:3000",
      "http://0.0.0.0:3000",
      "http://169.254.169.254:80",
      "http://127.0.0.1",
      "http://127.0.0.1:0",
      "http://127.0.0.1:65536",
      "http://127.0.0.1:3000/",
      "http://127.0.0.1:3000/api",
      "http://127.0.0.1:3000?x=1",
      "http://utilizator@127.0.0.1:3000",
      "http://user:parola@app:3000",
      "http://APP:3000",
      "http://-app:3000",
      "http://app_x:3000",
      "//app:3000",
      "app:3000",
      "http://app:3000 ",
      "http://app:3000\nhttp://evil.test:80",
    ]) {
      expect(parseInternalOrigin(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("adresa pe care aplicația se cheamă singură", () => {
  const requestOrigin = "https://0.0.0.0:3000";

  it("fără variabilă (dezvoltare): adresa cererii, ca până acum", () => {
    expect(resolveSelfOrigin(requestOrigin, {})).toBe(requestOrigin);
    expect(resolveSelfOrigin(requestOrigin, { INTERNAL_APP_ORIGIN: "" })).toBe(requestOrigin);
  });

  it("cu o variabilă validă: adresa internă, indiferent de cerere", () => {
    expect(resolveSelfOrigin(requestOrigin, { INTERNAL_APP_ORIGIN: "http://127.0.0.1:3000" })).toBe(
      "http://127.0.0.1:3000",
    );
  });

  it("cu o variabilă nevalidă (de exemplu o adresă externă): nu o folosește, rămâne adresa cererii", () => {
    for (const bad of ["https://evil.example", "http://evil.example:80", "http://127.0.0.1"]) {
      expect(resolveSelfOrigin(requestOrigin, { INTERNAL_APP_ORIGIN: bad }), bad).toBe(
        requestOrigin,
      );
    }
  });
});
