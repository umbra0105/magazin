/**
 * Proxy-ul pachetului de producție (Faza 18b): Caddyfile, serviciul Caddy din compose și profilul fără Caddy (panou de tip
 * Coolify). Testele citesc fișierele din depozit; dovada pe o stivă reală e în `docs/PROGRESS.md`.
 */
import { describe, expect, it } from "vitest";
import { parseComposeYaml, type Yaml } from "../support/compose-yaml";
import { appRouteDirs, read } from "../support/repo-files";

const PROD = "docker/docker-compose.prod.yml";
const CADDYFILE = "docker/Caddyfile";
const SECRET = "SECRETTOKEN123abc";

type Service = { [key: string]: Yaml };
const services = (): Record<string, Service> =>
  (parseComposeYaml(read(PROD)) as unknown as { services: Record<string, Service> }).services;
const list = (value: Yaml | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value.map(String) : [String(value)];

/** Regulile `regexp` din jurnalul de acces (modelul, înlocuirea), în ordinea din fișier, cu `${1}` scris ca `$1` pentru JS. */
function maskingRules(): Array<{ field: string; pattern: RegExp; replacement: string }> {
  return [
    ...read(CADDYFILE).matchAll(
      /^\s*((?:request|resp_headers)>[A-Za-z_>-]+)\s+regexp\s+`([^`]*)`\s+`([^`]*)`\s*$/gm,
    ),
  ].map((match) => ({
    field: match[1] ?? "",
    pattern: new RegExp(match[2] ?? "", "g"),
    replacement: (match[3] ?? "").replace(/\$\{(\d)\}/g, "$$$1"),
  }));
}
const masked = (field: string, value: string): string =>
  maskingRules()
    .filter((rule) => rule.field === field)
    .reduce((text, rule) => text.replace(rule.pattern, rule.replacement), value);

/** Rutele din aplicație care poartă un jeton sau o semnătură în adresă, găsite în directoarele aplicației. */
function tokenUrls(): string[] {
  const dirs = appRouteDirs();
  const clean = (dir: string): string =>
    "/" +
    dir
      .split("/")
      .filter((part) => !/^\(.*\)$/.test(part))
      .join("/");
  const fromSegments = dirs
    .filter((dir) => /\[(token|jeton|paymentId|paymentRef)\]/.test(dir))
    .map((dir) => clean(dir).replace(/\[(token|jeton|paymentId|paymentRef)\]/g, SECRET));
  const signed = dirs
    .filter((dir) => /(^|\/)signed\/\[\.\.\.path\]$/.test(dir))
    .map((dir) => clean(dir).replace("[...path]", `x/${SECRET}.bin`));
  return [
    ...fromSegments,
    ...signed,
    // rutele Better Auth (nu sunt directoare în aplicație) și parametrii de interogare cu jeton
    `/api/auth/reset-password/${SECRET}`,
    `/resetare-parola?token=${SECRET}`,
    `/verificare-email?token=${SECRET}`,
    `/storage/signed/private/x.pdf?exp=1&sig=${SECRET}`,
  ];
}

describe("Caddyfile", () => {
  it("HTTP/2 și HTTP/3, compresie, proxy către aplicație, fără antete de securitate duplicate", () => {
    const caddy = read(CADDYFILE);
    expect(caddy).toMatch(/protocols h1 h2 h3/);
    expect(caddy).toMatch(/encode zstd gzip/);
    expect(caddy).toMatch(/reverse_proxy app:3000/);
    expect(caddy).toMatch(/health_uri \/api\/health/);
    // HSTS, CSP și celelalte antete vin dintr-un singur loc: aplicația (Faza 18a)
    for (const header of [
      "Strict-Transport-Security",
      "Content-Security-Policy",
      "X-Frame-Options",
      "Referrer-Policy",
      "X-Content-Type-Options",
      "Permissions-Policy",
    ]) {
      expect(caddy, header).not.toMatch(
        new RegExp(`^\\s*(header|header_down)\\b.*${header}`, "im"),
      );
    }
  });

  it("clientul nu își poate alege adresa: nicio proxy de încredere declarată, adresa se ia din conexiune", () => {
    const caddy = read(CADDYFILE);
    expect(caddy).not.toMatch(/trusted_proxies/);
    expect(caddy).not.toMatch(/header_up\s+X-Forwarded-For/i);
    expect(caddy).not.toMatch(/client_ip_headers/);
  });

  it("jurnalul de acces trece printr-un filtru, fără cookie-uri și autorizări", () => {
    const caddy = read(CADDYFILE);
    expect(caddy).toMatch(/format filter/);
    expect(caddy).toMatch(/request>headers>Cookie delete/);
    expect(caddy).toMatch(/request>headers>Authorization delete/);
    expect(caddy).toMatch(/resp_headers>Set-Cookie delete/);
    // niciun jurnal nefiltrat
    const logBlocks = caddy.match(/^\s*log\b/gm) ?? [];
    expect(logBlocks.length).toBeGreaterThan(0);
    expect(caddy.match(/format filter/g)?.length).toBe(logBlocks.length);
  });

  it("jetoanele din adrese nu rămân în jurnal: orice rută cu jeton din aplicație e mascată", () => {
    const urls = tokenUrls();
    expect(urls.length).toBeGreaterThanOrEqual(12);
    expect(urls).toContain(`/admin/invitatie/${SECRET}`);
    expect(urls).toContain(`/oferta/${SECRET}`);
    for (const url of urls) {
      for (const field of [
        "request>uri",
        "request>headers>Referer",
        "resp_headers>Location",
      ] as const) {
        const logged = masked(
          field,
          field === "request>headers>Referer" ? `https://magazin.exemplu.ro${url}` : url,
        );
        expect(logged, `${field}: ${url}`).not.toContain(SECRET);
      }
    }
    // redirectul spre /autentificare poartă adresa cerută (cu jetonul) în `next`: în adresă, în Referer și în Location
    for (const next of [`/cont/produsele-mele/${SECRET}`, `/oferta/${SECRET}`]) {
      const url = `/autentificare?next=${encodeURIComponent(next)}`;
      expect(masked("request>uri", url)).not.toContain(SECRET);
      expect(masked("resp_headers>Location", url)).not.toContain(SECRET);
      expect(masked("request>headers>Referer", `https://magazin.exemplu.ro${url}`)).not.toContain(
        SECRET,
      );
    }
  });

  it("jurnalul: o singură regulă pe câmp (un filtru imbricat nu se aplică în Caddy), cu câmpurile care pot purta adresa", () => {
    const caddy = read(CADDYFILE);
    expect(caddy).not.toMatch(/wrap filter/);
    expect(
      maskingRules()
        .map((rule) => rule.field)
        .sort(),
    ).toEqual(["request>headers>Referer", "request>uri", "resp_headers>Location"]);
    // navigările din browser trimit adresa paginii și arborele de rute (cu jetonul) în aceste antete
    expect(caddy).toMatch(/request>headers>Next-Url delete/);
    expect(caddy).toMatch(/request>headers>Next-Router-State-Tree delete/);
  });

  it("mascarea nu strică restul adresei (căile obișnuite rămân citibile)", () => {
    expect(masked("request>uri", "/produs/pompa-de-caldura")).toBe("/produs/pompa-de-caldura");
    expect(masked("request>uri", "/oferta/ABC123")).toBe("/oferta/…");
    expect(masked("request>uri", "/cautare?q=pompa")).toBe("/cautare?…");
    expect(masked("request>uri", "/oferta/ABC123?x=1")).toBe("/oferta/…?…");
  });
});

describe("serviciul Caddy din compose (profilul `caddy`)", () => {
  const caddy = (): Service => services()["caddy"] ?? {};

  it("există doar în profilul `caddy`; restul serviciilor rulează în ambele profiluri", () => {
    expect(list(caddy()["profiles"])).toEqual(["caddy"]);
    expect(list(services()["caddy-init"]?.["profiles"])).toEqual(["caddy"]);
    for (const name of ["app", "worker", "postgres", "redis", "migrate"]) {
      expect(services()[name]?.["profiles"], name).toBeUndefined();
    }
    expect(read("docker/env.production.example")).toMatch(/^COMPOSE_PROFILES=caddy$/m);
  });

  it("singurul serviciu cu porturi publicate: 80, 443 și 443/udp (HTTP/3)", () => {
    expect(list(caddy()["ports"])).toEqual(["80:80", "443:443", "443:443/udp"]);
    for (const [name, service] of Object.entries(services())) {
      if (name !== "caddy") expect(service["ports"], name).toBeUndefined();
    }
  });

  it("rulează fără drepturi de root și fără capabilități în plus, cu volume pentru certificate", () => {
    const service = caddy();
    expect(service["user"]).toBe("1000:1000");
    expect(list(service["cap_drop"])).toEqual(["ALL"]);
    expect(list(service["security_opt"])).toContain("no-new-privileges:true");
    expect(service["restart"]).toBe("unless-stopped");
    expect((service["healthcheck"] as Service)?.["test"]).toBeDefined();
    expect(list(service["volumes"])).toEqual(
      expect.arrayContaining([
        "./Caddyfile:/etc/caddy/Caddyfile:ro",
        "caddy_data:/data",
        "caddy_config:/config",
      ]),
    );
    const init = services()["caddy-init"] ?? {};
    expect(init["restart"]).toBe("no");
    expect(list(init["volumes"])).toEqual(
      expect.arrayContaining(["caddy_data:/data", "caddy_config:/config"]),
    );
    expect((caddy()["depends_on"] as Record<string, Service>)["caddy-init"]).toEqual({
      condition: "service_completed_successfully",
    });
  });

  it("aplicația se expune doar în rețea (pentru Caddy sau pentru panou), niciodată pe gazdă", () => {
    expect(list(services()["app"]?.["expose"])).toEqual(["3000"]);
    expect(services()["app"]?.["ports"]).toBeUndefined();
  });

  it("domeniul și opțiunile globale vin din .env, descrise în exemplu", () => {
    const env = (caddy()["environment"] ?? {}) as Record<string, string>;
    expect(env["SITE_ADDRESS"]).toMatch(/^\$\{SITE_ADDRESS/);
    expect(env["CADDY_GLOBAL_OPTIONS"]).toMatch(/^\$\{CADDY_GLOBAL_OPTIONS/);
    const example = read("docker/env.production.example");
    expect(example).toMatch(/^#? ?SITE_ADDRESS=/m);
    expect(example).toMatch(/^#? ?CADDY_GLOBAL_OPTIONS=/m);
    const caddyfile = read(CADDYFILE);
    expect(caddyfile).toContain("{$SITE_ADDRESS}");
    expect(caddyfile).toContain("{$CADDY_GLOBAL_OPTIONS}");
  });
});
