import { describe, expect, it } from "vitest";
import { ipKey, resolveClientIp } from "./client-ip";

const h = (xff?: string) => new Headers(xff ? { "x-forwarded-for": xff } : {});
const direct = (trustedProxyHops: number) => ({ trustedProxyHops, behindCloudflare: false });
const cloudflare = { trustedProxyHops: 1, behindCloudflare: true };
/** Cererea așa cum ajunge de la proxy-ul pachetului: `peer` = cine s-a conectat la el; `visitor` = antetul Cloudflare. */
const via = (peer: string, visitor?: string) =>
  new Headers({
    "x-forwarded-for": peer,
    ...(visitor === undefined ? {} : { "cf-connecting-ip": visitor }),
  });

describe("resolveClientIp", () => {
  it("fără proxy de încredere (0) ignoră complet X-Forwarded-For", () => {
    expect(resolveClientIp(h("1.2.3.4"), direct(0))).toBeNull();
  });

  it("cu 1 proxy ia ultima adresă, nu pe cea scrisă de client", () => {
    expect(resolveClientIp(h("9.9.9.9, 203.0.113.7"), direct(1))).toBe("203.0.113.7");
  });

  it("cu 2 proxy-uri ia a doua de la dreapta", () => {
    expect(resolveClientIp(h("9.9.9.9, 203.0.113.7, 10.0.0.1"), direct(2))).toBe("203.0.113.7");
  });

  it("header lipsă sau mai scurt decât lanțul de proxy-uri => fără IP de încredere", () => {
    expect(resolveClientIp(h(), direct(1))).toBeNull();
    expect(resolveClientIp(h("1.1.1.1"), direct(2))).toBeNull();
    expect(resolveClientIp(undefined, direct(1))).toBeNull();
  });
});

describe("ipKey: IPv6 se cheamă pe /64 (C-40)", () => {
  it("IPv4 rămâne neschimbat", () => {
    expect(ipKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("toate adresele dintr-un /64 au aceeași cheie, în orice formă de scriere", () => {
    const a = ipKey("2001:db8:abcd:12::1");
    expect(a).toBe(ipKey("2001:0db8:abcd:0012:ffff:ffff:ffff:ffff"));
    expect(a).toBe(ipKey("2001:DB8:ABCD:12:1:2:3:4"));
    expect(a).toBe("2001:db8:abcd:12::/64");
  });

  it("alt /64 → altă cheie", () => {
    expect(ipKey("2001:db8:abcd:13::1")).not.toBe(ipKey("2001:db8:abcd:12::1"));
  });

  it("IPv6 mapat pe IPv4 devine IPv4; ::1 și adresele scurte se normalizează", () => {
    expect(ipKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("::1")).toBe("0:0:0:0::/64");
  });

  it("un șir care nu e adresă IP nu devine cheie (null), ca să nu intre text arbitrar în chei", () => {
    expect(ipKey("nu-e-ip")).toBeNull();
    expect(ipKey("999.1.1.1")).toBeNull();
    expect(ipKey("a".repeat(500))).toBeNull();
  });

  it("resolveClientIp întoarce cheia normalizată (IPv6 pe /64) și ignoră valori care nu sunt IP", () => {
    expect(resolveClientIp(h("9.9.9.9, 2001:db8:1:2:3:4:5:6"), direct(1))).toBe(
      "2001:db8:1:2::/64",
    );
    expect(resolveClientIp(h("9.9.9.9, nu-e-ip"), direct(1))).toBeNull();
  });
});

describe("resolveClientIp: site în spatele Cloudflare (auth.behindCloudflare)", () => {
  it.each([["162.158.1.2"], ["104.16.0.1"], ["2606:4700::6810:1"], ["::ffff:162.158.1.2"]])(
    "conexiune de la o adresă Cloudflare (%s): adresa vizitatorului vine din CF-Connecting-IP",
    (edge) => {
      expect(resolveClientIp(via(edge, "203.0.113.7"), cloudflare)).toBe("203.0.113.7");
    },
  );

  it("vizitatorul IPv6 se cheamă tot pe /64", () => {
    expect(resolveClientIp(via("162.158.1.2", "2001:db8:1:2:3:4:5:6"), cloudflare)).toBe(
      "2001:db8:1:2::/64",
    );
  });

  it("cine ocolește Cloudflare și își scrie singur antetul rămâne cu adresa lui", () => {
    expect(resolveClientIp(via("198.51.100.9", "203.0.113.7"), cloudflare)).toBe("198.51.100.9");
    // nici o adresă Cloudflare scrisă de el la începutul lui X-Forwarded-For nu ajută: se citește doar ce pune proxy-ul
    expect(resolveClientIp(via("162.158.1.2, 198.51.100.9", "203.0.113.7"), cloudflare)).toBe(
      "198.51.100.9",
    );
  });

  it.each([
    ["172.63.255.255", "172.63.255.255"],
    ["172.64.0.0", "203.0.113.7"],
    ["172.71.255.255", "203.0.113.7"],
    ["172.72.0.0", "172.72.0.0"],
  ])("marginile unui interval Cloudflare: %s", (edge, expected) => {
    expect(resolveClientIp(via(edge, "203.0.113.7"), cloudflare)).toBe(expected);
  });

  it.each([[undefined], ["nu-e-ip"], ["203.0.113.7, 198.51.100.1"]])(
    "antet Cloudflare lipsă sau greșit (%s): rămâne adresa conexiunii",
    (visitor) => {
      expect(resolveClientIp(via("162.158.1.2", visitor), cloudflare)).toBe("162.158.1.2");
    },
  );

  it("cu setarea oprită antetul nu se citește, nici de la o adresă Cloudflare", () => {
    expect(resolveClientIp(via("162.158.1.2", "203.0.113.7"), direct(1))).toBe("162.158.1.2");
  });

  it("fără proxy de încredere (0) nu se citește niciun antet", () => {
    expect(
      resolveClientIp(via("162.158.1.2", "203.0.113.7"), {
        trustedProxyHops: 0,
        behindCloudflare: true,
      }),
    ).toBeNull();
  });
});
