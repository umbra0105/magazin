import { BlockList, isIP } from "node:net";

/**
 * Adresele de la care Cloudflare se conectează la serverul magazinului, publicate de Cloudflare la
 * https://www.cloudflare.com/ips-v4 și https://www.cloudflare.com/ips-v6 (citite la 2026-12-24). Se schimbă rar; când se
 * schimbă, se actualizează AICI, în singurul loc care le folosește (vezi docs/package/CLOUDFLARE.md).
 */
export const CLOUDFLARE_RANGES: readonly string[] = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

const list = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [address, prefix] = range.split("/") as [string, string];
  list.addSubnet(address, Number(prefix), address.includes(":") ? "ipv6" : "ipv4");
}

/** `true` dacă adresa (IPv4 sau IPv6, inclusiv IPv4 mapat) e a unui server Cloudflare. */
export function isCloudflareAddress(address: string): boolean {
  const value = address.trim();
  const family = isIP(value);
  // `BlockList` recunoaște singur un IPv4 mapat pe IPv6 în regulile IPv4
  return family !== 0 && list.check(value, family === 6 ? "ipv6" : "ipv4");
}
