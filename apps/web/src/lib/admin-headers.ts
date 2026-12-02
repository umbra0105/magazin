/**
 * Antetele zonei de admin, inclusiv previzualizarea ciornei (`/admin/previzualizare/…`): niciodată în cache partajat sau de
 * browser și niciodată indexată. Folosite de `next.config.ts`.
 */
export function adminPrivateHeaders() {
  const privateNoIndex = [
    { key: "Cache-Control", value: "no-store, max-age=0" },
    { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  ];
  return [
    { source: "/admin", headers: privateNoIndex },
    { source: "/admin/:path*", headers: privateNoIndex },
    { source: "/api/admin/:path*", headers: privateNoIndex },
  ];
}
