# Extensii: personalizări fără modificarea core-ului (Faza 19)

Documentul e pentru OPERATOR (cel care administrează serverul). Un client nu primește niciodată o versiune modificată a codului:
orice personalizare se face prin **setări, temă, blocuri CMS** sau printr-o **extensie**. Există două feluri de extensii, cu
mecanisme diferite.

| | Extensie de comportament | Extensie de interfață |
| --- | --- | --- |
| Ce face | reacționează la evenimente (notificări), schimbă texte afișate | înlocuiește un card de produs sau subsolul; adaugă un bloc CMS nou |
| Când se aplică | la pornire, **fără rebuild** (repornești aplicația și worker-ul) | la construirea imaginii: cere o **imagine proprie a clientului** |
| Unde stă | `extensions/<nume>/` | `extensions/overrides/` și `extensions/blocks/` |
| Cum o pui | copiezi folderul pe server | o include imaginea; actualizarea rulează cu `update.sh` |

Folderul `extensions/` stă lângă `docker/`, în folderul pachetului. Se montează **doar-citire** în aplicație și în worker
(`/app/extensions`, variabila `EXTENSIONS_DIR`). Actualizarea (`update.sh`) **nu îl atinge niciodată**; apare doar în copia de siguranță.

## ⚠️ Ce trebuie să știi înainte

1. **O extensie rulează cu drepturile procesului aplicației.** NU este un sandbox: cod rău intenționat dintr-o extensie poate citi
   ce poate citi aplicația (baza de date, `APP_KEY`). Pune pe server doar cod scris sau citit integral de tine.
2. **Nu se încarcă cod din administrare.** Nicio rută, acțiune sau ecran din browser nu scrie în `extensions/`. Ecranul «Sistem» →
   «Extensii» e doar de citire.
3. **Extensiile ating doar ce nu e bani.** Nicio extensie nu poate schimba prețuri, stoc, plăți, TVA, facturi, rezervări, puncte sau
   vouchere și niciun hook nu poate anula, bloca sau modifica o comandă, o plată sau un total. Nu există (și nu va exista) un filtru
   de calcul al prețului.
4. Un handler care pică, agață sau e lent **nu afectează niciodată comanda sau cererea clientului**: evenimentele rulează după ce
   tranzacția s-a încheiat, în worker, izolate și cu timp limită. Un ciclu sincron infinit într-un handler nu poate fi oprit din interiorul
   procesului: i se ignoră rezultatul, iar după 5 căderi la rând extensia e oprită până la repornire.

## Extensie de comportament

Un folder cu două fișiere. Numele folderului = numele extensiei (litere mici, cifre, cratime).

```
extensions/
└─ salut/
   ├─ extension.json
   └─ index.mjs
```

`extension.json` (manifest; orice câmp în plus sau lipsă = extensia se dezactivează):

```json
{
  "name": "salut",
  "version": "1.0.0",
  "description": "Un slogan și o notificare",
  "core": { "min": "0.1.0", "max": "1.0.0" },
  "entry": "index.mjs",
  "hooks": { "events": ["order.placed"], "filters": ["storefront.tagline"] }
}
```

- `core`: versiunea de aplicație compatibilă (`min` inclus, `max` exclus, opțional). Altfel extensia se dezactivează cu motivul scris.
- `entry`: calea relativă a unui fișier `.mjs` sau `.js` din folderul extensiei (fără `..`, fără legături simbolice).
- `hooks`: ce puncte de extensie folosești. Ce nu e declarat aici nu se poate înregistra (extensia se dezactivează).

`index.mjs`:

```js
export default function register(api) {
  // filtru de prezentare: sincron, întoarce o valoare de aceeași formă ({ text })
  api.filter("storefront.tagline", (value) => ({ text: value.text + " ✓" }));

  // eveniment: notificare după commit; valoarea întoarsă se ignoră
  api.on("order.placed", async (payload) => {
    api.log.info(`comandă ${payload.orderNumber}`);
  });
}
```

`api` are doar: `api.on`, `api.filter`, `api.log.info|warn` și `api.extension` (nume, versiune). Nimic altceva nu se dă extensiei.

### Evenimentele (`on`)

Cel mult trei, toate **notificări după commit** (din jurnalul comenzii, la cel puțin 30 de secunde de la creare și cel mult ~10 secunde
de verificare). Livrarea e «cel puțin o dată»: folosește `eventId` ca să deduplici.

| Eveniment | Când | Date primite |
| --- | --- | --- |
| `order.placed` | comanda a fost plasată | `eventId`, `orderId`, `orderNumber`, `occurredAt`, `currency`, `totalMinor`, `email` |
| `order.paid` | plata a fost confirmată | `eventId`, `orderId`, `orderNumber`, `occurredAt` |
| `order.shipped` | comanda a fost expediată | `eventId`, `orderId`, `orderNumber`, `occurredAt` |

Datele sunt **înghețate** (o copie per handler). **Niciodată** `costPrice`, parole, chei, token-uri sau date de card nu ajung la o extensie.
Singura dată personală e `email` la `order.placed`; vezi `docs/INTREBARI-AVOCAT.md`, întrebarea 20.1. O extensie nouă nu primește comenzile
vechi, doar pe cele de după prima pornire a ei.

### Filtrele (`filter`)

Cel mult două, doar de **prezentare**, sincrone. Valoarea întoarsă e validată cu Zod: orice altceva decât forma cerută (inclusiv text cu
`<` sau `>`) se ignoră și rămâne valoarea de dinainte. Buget de 50 ms pe filtru; peste el rezultatul se ignoră.

| Filtru | Valoare | Unde se vede |
| --- | --- | --- |
| `storefront.tagline` | `{ text }` (până la 200 de caractere, text simplu) | sloganul din subsolul vitrinei |
| `storefront.announcement` | `{ text }` (1–200 de caractere, text simplu) | textul barei de anunț |

### Cum o pui pe server, cum o scoți

1. Copiezi folderul în `extensions/` (de exemplu `scp -r salut deploy@server:magazin/extensions/`).
2. Repornești aplicația și worker-ul: `docker compose -p ecom -f docker/docker-compose.prod.yml --env-file docker/.env restart app worker`.
3. Verifici în «Sistem» → «Extensii»: extensia apare «Încărcată», sau «Dezactivată» cu motivul.
4. O scoți ștergând folderul și repornind aplicația și worker-ul.

Dacă o extensie nu se încarcă (manifest greșit, versiune incompatibilă, cod care aruncă), **magazinul pornește oricum**, fără ea, iar motivul
apare în ecran și în jurnalul aplicației.

### Modul sigur (magazin fără nicio extensie)

- Din «Sistem» → «Extensii» → «Pornește modul sigur» (Owner; cu confirmare și audit): la următoarea repornire nu se mai încarcă nicio extensie,
  chiar dacă folderul are conținut. Înlocuirile de componente și blocurile din extensii nu se mai arată nici ele (rămân doar în imagine).
- Dacă aplicația nu mai pornește deloc: scoate din `docker/docker-compose.prod.yml` linia
  `- ${ECOM_EXTENSIONS_DIR:-../extensions}:/app/extensions:ro` din ambele servicii (`app` și `worker`) și pornește stiva.
  Fără folder, comportamentul e identic cu cel de bază.

## Extensie de interfață

Fiind componente React, se includ la `next build`: ele cer o **imagine proprie** a clientului, construită de tine (conducta de imagini per
client e a Fazei 21). Folderul `extensions/` trebuie să existe în contextul de build; `scripts/image-build.sh` rulează
`scripts/generate-extension-ui.mjs`, care copiază fișierele în aplicație și generează hărțile. Fără folder, hărțile sunt goale.

### Înlocuirea unei componente

Doar două componente sunt «înlocuibile» (listă închisă): `ProductCard` (cardul de produs din liste) și `StoreFooter` (subsolul). Un
fișier `extensions/overrides/<Nume>.tsx`, cu `export default`, care primește **aceleași proprietăți** ca originalul (tipurile sunt verificate la build):

```tsx
// extensions/overrides/ProductCard.tsx
import { ProductCard as Base, type ProductCardProps } from "@ecom/ui";

export default function ProductCard(props: ProductCardProps) {
  return <Base {...props} />;
}
```

Proprietățile conțin doar valori de afișat (titlu, preț formatat, imagine); niciodată date de cost. Un alt nume de fișier oprește construirea.

### Un bloc CMS nou

Un fișier `extensions/blocks/<cheie>.tsx` (cheia: litere mici, cifre, cratime) care exportă `definition` (câmpuri dintr-o listă închisă) și,
implicit, componenta de randare. Blocul apare în editorul de pagini, cu formularul generat din câmpuri, sub tipul `ext-<cheie>`:

```tsx
import type { ExtensionBlockDefinition } from "@ecom/core";
import type { ExtensionBlockProps } from "@/extensions-map/block-types";

export const definition: ExtensionBlockDefinition = {
  key: "promo",
  label: "Promoție",
  fields: [
    { name: "title", kind: "text", max: 80, required: true, label: "Titlu" },
    { name: "count", kind: "integer", min: 1, max: 9, label: "Număr" },
    { name: "tone", kind: "choice", options: ["info", "cald"], label: "Ton" },
    { name: "link", kind: "link", label: "Legătură" },
    { name: "image", kind: "media", label: "Imagine" },
    { name: "body", kind: "richText", label: "Text" },
  ],
  defaults: { title: "Promoție", count: 3, tone: "info", link: "", image: null, body: "" },
};

export default function Promo({ data, images, RichText }: ExtensionBlockProps) {
  return (
    <section>
      <h2>{String(data["title"])}</h2>
      <RichText html={String(data["body"] ?? "")} />
    </section>
  );
}
```

- Tipurile de câmp: `text`, `textarea`, `integer` (număr), `choice` (alegere), `link`, `media` (imagine din biblioteca media), `richText`.
  Schema Zod se **construiește** din declarație (nu o aduci tu), deci datele sunt mereu validate la scriere și la citire.
- **Orice HTML trece prin sanitizatorul comun** (`sanitizeBlockHtml`). Textul îmbogățit se desenează doar prin `RichText`: o extensie nu are
  voie să folosească `dangerouslySetInnerHTML` (generatorul respinge fișierul). Un bloc nu poate pune în pagină conținut nesanitizat.
- Dacă extensia dispare din imagine, blocurile `ext-<cheie>` rămân în bază, dar **se sar la afișare** (pagina rămâne cu restul blocurilor).
- O eroare de randare în bloc e izolată: pagina rămâne, blocul dispare.

## Verificări și ecrane

«Sistem» → «Extensii» (Owner): lista, starea, motivul dezactivării, versiunea de aplicație cerută, ce s-a găsit în `overrides/` și `blocks/`,
modul sigur. «Sistem» → «Actualizări»: vezi `docs/package/ACTUALIZARE.md`.

## Ce nu poate face o extensie (și ce nu s-a construit)

Nu poate: schimba prețuri, stoc, plăți, TVA, facturi, rezervări, puncte, vouchere; anula, bloca sau modifica o comandă; citi `costPrice`;
fi încărcată din administrare; scrie în `extensions/` din browser. Nu există `price.calculate`, `order.before_place` sau `checkout.fields`
(ultimul ar cere schimbare de schemă; rămâne pentru o fază viitoare). Nu s-au construit: scripturi custom din setări (amânat), verificare online
de versiuni (vine cu licența transparentă, mai târziu), conducta de imagini per client (Faza 21).
