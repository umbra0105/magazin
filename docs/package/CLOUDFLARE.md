# Cloudflare în fața magazinului (plan gratuit)

## Ce face setarea din administrare

«Setări» → «Securitate» → «Adresa vizitatorului» → **«Site-ul e în spatele Cloudflare»** (`auth.behindCloudflare`, implicit
oprită). Cu ea pornită, aplicația ia adresa vizitatorului din antetul `CF-Connecting-IP` **numai** când conexiunea vine de la
o adresă Cloudflare (lista publică, în `packages/core/src/auth/cloudflare-ranges.ts`). Cine ocolește Cloudflare și se
conectează direct la server își poate scrie antetul, dar adresa lui nu e a Cloudflare, deci rămâne cu adresa lui reală.
`auth.trustedProxyHops` rămâne 1 (Caddy din pachet). Fără bifă, în spatele Cloudflare toate limitele pe adresă văd serverele
Cloudflare în loc de vizitatori.

Nu se folosesc chei sau API Cloudflare.

## Setarea în Cloudflare

1. Înregistrările DNS ale domeniului **și ale «www»** rămân întâi **«DNS only»** (nor gri), până când Caddy obține certificatele.
2. «SSL/TLS»: **Full (strict)**. Nu «Flexible».
3. Apoi «Proxied» (nor portocaliu), la amândouă. Redirecționarea «www» → domeniu o face Caddy, și prin Cloudflare.
4. Oprite: «Rocket Loader», «Email Address Obfuscation» (injectează scripturi pe care politica de securitate le blochează),
   «Always Use HTTPS» (Caddy redirecționează deja) și regulile «Cache everything» (ar putea servi pagina unui client altuia).

Denumirile din ecranele Cloudflare pot diferi: nu au fost verificate pe un cont.

## Nedovedit până la serverul real

- Reînnoirea certificatului Let's Encrypt prin proxy-ul Cloudflare (verifică după ~60 de zile).
- Cloudflare Tunnel nu e acoperit (adresa conexiunii nu mai e una Cloudflare).

## Întreținerea listei de adrese

Sursele: <https://www.cloudflare.com/ips-v4> și <https://www.cloudflare.com/ips-v6> (citite la 2026-12-24). Dacă se schimbă,
se actualizează fișierul de mai sus și se livrează o versiune nouă.
