import { describe, expect, it } from "vitest";
import {
  STATIC_SECURITY_HEADERS,
  buildContentSecurityPolicy,
  emptyCspSources,
  hstsValue,
  type CspSources,
} from "./security-headers";

const sources = (over: Partial<CspSources> = {}): CspSources => ({ ...emptyCspSources(), ...over });

/** Politica ca hartă `directivă → surse`. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name as string, values];
      }),
  );
}

const strict = (over: Partial<CspSources> = {}, development = false) =>
  directives(buildContentSecurityPolicy({ sources: sources(over), nonce: "abc123", development }));
const cached = (over: Partial<CspSources> = {}, development = false) =>
  directives(buildContentSecurityPolicy({ sources: sources(over), nonce: null, development }));

describe("politica strictă (pagini dinamice)", () => {
  it("are directivele cerute", () => {
    const policy = strict();
    expect(policy.get("default-src")).toEqual(["'self'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'self'"]);
    expect(policy.get("frame-ancestors")).toEqual(["'self'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(policy.get("script-src")).toEqual(["'self'", "'nonce-abc123'"]);
    expect(policy.get("script-src-attr")).toEqual(["'none'"]);
  });

  it("în producție scripturile nu au niciodată unsafe-inline, unsafe-eval, strict-dynamic sau scheme largi", () => {
    const script = strict({ script: ["https://*.googletagmanager.com"] }).get("script-src") ?? [];
    for (const forbidden of ["'unsafe-inline'", "'unsafe-eval'", "*", "https:", "data:", "blob:"]) {
      expect(script, forbidden).not.toContain(forbidden);
    }
  });

  it("doar în dezvoltare admite unsafe-eval (cerut de Next), niciodată unsafe-inline", () => {
    const script = strict({}, true).get("script-src") ?? [];
    expect(script).toContain("'unsafe-eval'");
    expect(script).not.toContain("'unsafe-inline'");
  });

  it("pune sursele din configurație exact în directivele lor", () => {
    const policy = strict({
      img: ["https://cdn.example.test"],
      media: ["https://media.example.test"],
      connect: ["https://sentry.example.test"],
      frame: ["https://iframe.example.test"],
      formAction: ["https://plata.example.test"],
      script: ["https://scripturi.example.test"],
    });
    expect(policy.get("img-src")).toEqual(["'self'", "data:", "blob:", "https://cdn.example.test"]);
    expect(policy.get("media-src")).toEqual(["'self'", "blob:", "https://media.example.test"]);
    expect(policy.get("connect-src")).toEqual(["'self'", "https://sentry.example.test"]);
    expect(policy.get("frame-src")).toEqual(["'self'", "https://iframe.example.test"]);
    expect(policy.get("form-action")).toEqual(["'self'", "https://plata.example.test"]);
    expect(policy.get("script-src")).toContain("https://scripturi.example.test");
  });
});

describe("politica paginilor servite din cache (acasă, produs, CMS, 404)", () => {
  it("nu restricționează scripturile: fără default-src și fără script-src, dar blochează atributele on…=", () => {
    const policy = cached();
    expect(policy.has("default-src")).toBe(false);
    expect(policy.has("script-src")).toBe(false);
    expect(policy.get("script-src-attr")).toEqual(["'none'"]);
  });

  it("restul directivelor sunt aceleași ca la politica strictă", () => {
    const over = {
      img: ["https://cdn.example.test"],
      connect: ["https://sentry.example.test"],
      formAction: ["https://plata.example.test"],
      script: ["https://scripturi.example.test"],
    };
    const full = strict(over);
    full.delete("default-src");
    full.delete("script-src");
    expect(cached(over)).toEqual(full);
  });

  it("nu scrie niciodată unsafe-inline în vreo directivă de scripturi, nici în dezvoltare", () => {
    const policy = buildContentSecurityPolicy({
      sources: emptyCspSources(),
      nonce: null,
      development: true,
    });
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(policy).not.toContain("unsafe-eval");
  });
});

describe("sursele din configurație nu pot adăuga directive", () => {
  it("o valoare cu «;», spațiu, virgulă sau ghilimele e ignorată", () => {
    const policy = strict({
      img: ["https://a.test; script-src *", "https://b.test https://c.test", "'unsafe-inline'"],
      script: ["'unsafe-inline'", "*", "data:", "https://d.test,https://e.test"],
    });
    expect(policy.get("img-src")).toEqual(["'self'", "data:", "blob:"]);
    expect(policy.get("script-src")).toEqual(["'self'", "'nonce-abc123'"]);
  });

  it("un nonce cu caractere nepermise e refuzat", () => {
    expect(() =>
      buildContentSecurityPolicy({
        sources: emptyCspSources(),
        nonce: "a'; script-src *",
        development: false,
      }),
    ).toThrow();
  });
});

describe("antetele fixe", () => {
  it("nosniff, Referrer-Policy, X-Frame-Options și Permissions-Policy", () => {
    const map = new Map(STATIC_SECURITY_HEADERS.map(({ key, value }) => [key, value]));
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(map.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  });
});

describe("HSTS", () => {
  it("doar în producție și doar pe https: 180 de zile, fără includeSubDomains și preload", () => {
    expect(hstsValue({ appUrl: "https://magazin.example.test", isProduction: true })).toBe(
      "max-age=15552000",
    );
    expect(hstsValue({ appUrl: "http://magazin.example.test", isProduction: true })).toBeNull();
    expect(hstsValue({ appUrl: "https://magazin.example.test", isProduction: false })).toBeNull();
    expect(hstsValue({ appUrl: "nu e o adresă", isProduction: true })).toBeNull();
  });
});
