import { describe, expect, it } from "vitest";
import { collectCspSources, type CspSourceInput } from "./csp-sources";

const base: CspSourceInput = {
  appUrl: "https://magazin.example.test",
  storage: { driver: "local" },
  digitalS3: null,
  bunny: false,
  cardProvider: null,
  analytics: false,
  sentryDsn: "",
  brandingUrls: [],
};
const collect = (over: Partial<CspSourceInput> = {}) => collectCspSources({ ...base, ...over });
const everything = (over: Partial<CspSourceInput> = {}) => Object.values(collect(over)).flat();

describe("sursele CSP din configurația instalării", () => {
  it("fără integrări: doar originea din APP_URL, pentru fișierele cu adresă absolută", () => {
    expect(collect()).toEqual({
      img: ["https://magazin.example.test"],
      media: ["https://magazin.example.test"],
      connect: [],
      frame: [],
      formAction: [],
      script: [],
    });
  });

  it("GA4 doar când e configurat și activ", () => {
    expect(everything().join(" ")).not.toMatch(/google/);
    const on = collect({ analytics: true });
    expect(on.script).toContain("https://*.googletagmanager.com");
    expect(on.img).toContain("https://*.google-analytics.com");
    expect(on.connect).toEqual(
      expect.arrayContaining([
        "https://*.google-analytics.com",
        "https://*.analytics.google.com",
        "https://*.googletagmanager.com",
      ]),
    );
  });

  it("Sentry doar dacă există DSN, și numai originea lui (fără cheie)", () => {
    expect(collect().connect).toEqual([]);
    expect(collect({ sentryDsn: "https://cheie@sentry.example.test/42" }).connect).toEqual([
      "https://sentry.example.test",
    ]);
    expect(collect({ sentryDsn: "nu e un DSN" }).connect).toEqual([]);
  });

  it("furnizorul de card activ intră în form-action, după modul lui; DEMO nu adaugă nimic", () => {
    expect(collect({ cardProvider: { code: "netopia", mode: "test" } }).formAction).toEqual([
      "https://secure.sandbox.netopia-payments.com",
    ]);
    expect(collect({ cardProvider: { code: "netopia", mode: "live" } }).formAction).toEqual([
      "https://secure.mobilpay.ro",
    ]);
    expect(collect({ cardProvider: { code: "euplatesc", mode: "test" } }).formAction).toEqual([
      "https://secure.euplatesc.ro",
    ]);
    expect(collect({ cardProvider: { code: "demo", mode: "demo" } }).formAction).toEqual([]);
  });

  it("stocarea S3: imagini și media din bucket și CDN, iar descărcările semnate în form-action", () => {
    const got = collect({
      storage: {
        driver: "s3",
        endpoint: "https://s3.example.test:9000",
        publicUrl: "https://cdn.example.test/fisiere",
        bucket: "magazin",
        forcePathStyle: true,
      },
    });
    for (const list of [got.img, got.media]) {
      expect(list).toContain("https://s3.example.test:9000");
      expect(list).toContain("https://cdn.example.test");
    }
    expect(got.formAction).toEqual(["https://s3.example.test:9000"]);
  });

  it("S3 fără stil pe cale: și gazda virtuală bucket.endpoint", () => {
    const got = collect({
      storage: {
        driver: "s3",
        endpoint: "https://s3.example.test",
        bucket: "magazin",
        forcePathStyle: false,
      },
    });
    expect(got.img).toContain("https://magazin.s3.example.test");
    expect(got.formAction).toContain("https://magazin.s3.example.test");
  });

  it("bucketul propriu pentru fișiere digitale și Bunny", () => {
    const got = collect({
      digitalS3: { endpoint: "https://fisiere.example.test", bucket: "b", forcePathStyle: true },
      bunny: true,
    });
    expect(got.media).toContain("https://fisiere.example.test");
    expect(got.formAction).toContain("https://fisiere.example.test");
    expect(got.frame).toEqual(["https://iframe.mediadelivery.net"]);
    expect(collect().frame).toEqual([]);
  });

  it("logo-ul și favicon-ul cu adresă externă intră în img; căile locale și valorile goale nu", () => {
    const got = collect({
      brandingUrls: ["https://imagini.example.test/logo.png", "/media/favicon.png", null],
    });
    expect(got.img).toEqual(["https://magazin.example.test", "https://imagini.example.test"]);
  });
});
