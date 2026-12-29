/**
 * Specurile E2E care rescriu stocul pe TOT catalogul (citirea din Oblio, aici cu stoc DEMO) sau schimbă starea comună a
 * stocului: rulează într-un proiect Playwright propriu, după proiectul principal, ca alte fișiere să nu vadă cantitățile
 * schimbate sub ele. Tot aici: `appearance-editor.spec.ts`, care schimbă setări comune întregii aplicații (tema, variantele de pagină,
 * modul de mentenanță, care face ca ORICE pagină a vitrinei să răspundă 503): alte specuri care vizitează vitrina nu au voie să ruleze
 * în paralel cu el. `cart-free-shipping.spec.ts` schimbă pragul de transport gratuit, vizibil în coșul oricărui client.
 */
export const GLOBAL_STATE_SPEC_FILES: readonly string[] = [
  "stock.spec.ts",
  "oblio-stock.spec.ts",
  "appearance-editor.spec.ts",
  "cart-free-shipping.spec.ts",
];

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Potrivește calea completă a unui fișier din listă (separator `/` sau `\`), nu și sufixe ca `.bak`. */
export const globalStateSpecPattern = new RegExp(
  `[\\\\/](?:${GLOBAL_STATE_SPEC_FILES.map(escape).join("|")})$`,
);

/**
 * Fluxurile de comenzi și de oferte din admin (Faza 11): lucrează cu LISTELE comune de comenzi și de oferte și cu curățarea globală
 * a comenzilor E2E (`removeE2eOrders`), deci rulează într-un proiect propriu, după toate celelalte, fiecare fișier serial:
 * în paralel cu alte specuri, o comandă în lucru ar putea fi ștearsă de curățarea altui fișier, iar specurile cu plan pe tot
 * catalogul mută stocul tuturor variantelor.
 *
 * Tot aici `loyalty.spec.ts` (Faza 15b): pornește flag-ul `loyalty` și setările programului, comune întregii aplicații (elemente
 * noi în meniul de admin, pe pagina produsului și în checkout), deci nu poate sta în proiectul principal (de exemplu `admin.spec.ts`
 * afirmă că meniul nu are punctele cu flag-ul oprit). Își șterge și el doar comenzile lui, pe tag. Cele două fișiere scriu și
 * șterg aceleași setări de checkout, de aceea proiectul are `workers: 1`: rulează pe rând. La fel `pickup-collect.spec.ts`
 * (mini-faza `ridicare-incasare`): pornește aceleași puncte și aceleași setări de checkout. Și `vouchers.spec.ts` (Faza 15c):
 * pornește flag-ul `vouchers`, tratamentul fiscal și facturarea DEMO, comune întregii aplicații. Și `card-add-to-cart.spec.ts`
 * (mini-faza `card-adauga-in-cos`): își pune produsele primele pe pagina de start (ordinea recomandată, comună), pornește flag-ul
 * `wishlist` și scrie setările de checkout; la fel
 * `cerinte-legale-capturi.spec.ts`. Și `content.spec.ts` (Faza 16a): schimbă pagina de start și meniurile vitrinei,
 * comune întregii aplicații (le readuce la final). Și `content16c.spec.ts` (Faza 16c): pornește flag-urile `blog` și `faq`,
 * afișează bannere pe pagina de start și schimbă setările formularului de contact. Și `legal.spec.ts` (Faza 16d): publică pagini legale,
 * ceea ce schimbă acordul de la comandă și subsolul vitrinei (le golește la final). Și `checkout-refusals.spec.ts`: pornește furnizorul de card DEMO, comun aplicației. Capturile fazelor,
 * `faza16a-capturi.spec.ts`, `faza16b-capturi.spec.ts`, `faza16c-capturi.spec.ts` și `faza16d-capturi.spec.ts`, schimbă aceleași lucruri.
 * Și `discounts.spec.ts` cu `faza17a-capturi.spec.ts` (Faza 17a): scriu aceleași setări de checkout și plasează comenzi.
 * Și `reviews.spec.ts` cu `faza17b-capturi.spec.ts` (Faza 17b): pornesc flag-ul `reviews`, comun întregii aplicații (meniul adminului,
 * pagina produsului, cardurile din liste), și îl opresc la final.
 * Și `newsletter.spec.ts`, `abandoned-cart.spec.ts` și `faza17c-capturi.spec.ts` (Faza 17c): pornesc flag-urile `newsletter` și
 * `abandonedCart` (subsolul vitrinei, checkout-ul, meniul adminului) și le opresc la final.
 * Și `seo-feed-analytics.spec.ts` și `faza17d-capturi.spec.ts` (Faza 17d): pornesc flag-urile `merchantFeed`, `analytics` și `reviews`
 * (feed-ul, meniul adminului, scripturile și datele structurate ale vitrinei), pun ID-ul de măsurare GA4 în setări și plasează comenzi;
 * le opresc la final.
 * Și `security-headers.spec.ts` (Faza 18a): își pune un produs primul pe pagina de start, scrie setările de checkout și, pentru
 * sursele politicii de conținut, flag-ul `analytics`, ID-ul GA4 și furnizorul de card, pe care le readuce la final.
 * La fel `security-settings.spec.ts` (Faza 18a): schimbă setări de autentificare (inclusiv proxy-urile de încredere).
 * Și `forms-activation.spec.ts` (Faza 18a): pornește flag-urile `reviews`, `wishlist` și `newsletter` și plasează comenzi.
 * Și `onboarding.spec.ts` (Faza 18d): ascunde lista «Primii pași» și confirmă memento-ul `APP_KEY`, setări comune Panoului oricui
 * (le șterge la început și la final); la fel `faza18d-capturi.spec.ts`
 * Și `two-factor.spec.ts` (Faza 20c): pornește comutatorul «2FA obligatorie», care ar trimite la configurare orice alt cont de
 * admin din teste (îl șterge la final; `global-setup` îl oprește și după o rulare întreruptă).
 * Și `retragere.spec.ts` (mini-faza `cerinte-legale`): pune destinatarii interni, comuni aplicației.
 * Și `garantie-legala.spec.ts` (aceeași mini-fază): scrie setările de checkout.
 * Și `admin-features.spec.ts` (mini-faza `functii-optionale`): pornește și oprește din ecran flag-urile `blog`, `faq` și
 * `wishlist` și pornește programul de puncte; le oprește la final.
 * Și `admin-temelie.spec.ts` (mini-faza `admin-temelie`): schimbă aspectul și tema, din care vin culorile adminului.
 * Și `admin-panou-comenzi.spec.ts` (mini-faza cu același nume): compară cifrele din Panou cu listele, pe tot magazinul.
 * Și `admin-ecrane.spec.ts` cu `admin-ecrane-capturi.spec.ts` (mini-faza `admin-ecrane`): pornesc toate funcțiile opționale.
 * Și `page-editor.spec.ts` (mini-faza `editor-pagini`): publică pe pagina de start, schimbă tema și pornește `portfolio`.
 * Și `store-editor.spec.ts` (mini-faza `editor-magazin`): publică texte, meniuri, antet și logo ale întregii vitrine.
 */
export const ORDER_FLOW_SPEC_FILES: readonly string[] = [
  "admin-features.spec.ts",
  "portfolio.spec.ts",
  "orders-offers.spec.ts",
  "retragere.spec.ts",
  "garantie-legala.spec.ts",
  "cerinte-legale-capturi.spec.ts",
  "loyalty.spec.ts",
  "pickup-collect.spec.ts",
  "vouchers.spec.ts",
  "card-add-to-cart.spec.ts",
  // asistentul de instalare (Faza 18c): bază, server și port proprii; aici ca să ruleze singur (un server în plus cere memorie)
  "install.spec.ts",
  "security-headers.spec.ts",
  "security-settings.spec.ts",
  "forms-activation.spec.ts",
  "onboarding.spec.ts",
  "faza18d-capturi.spec.ts",
  "faza18a-capturi.spec.ts",
  "checkout-refusals.spec.ts",
  "content.spec.ts",
  "content16c.spec.ts",
  "legal.spec.ts",
  "faza16a-capturi.spec.ts",
  "faza16b-capturi.spec.ts",
  "faza16c-capturi.spec.ts",
  "faza16d-capturi.spec.ts",
  "discounts.spec.ts",
  "faza17a-capturi.spec.ts",
  "reviews.spec.ts",
  "faza17b-capturi.spec.ts",
  "newsletter.spec.ts",
  "abandoned-cart.spec.ts",
  "faza17c-capturi.spec.ts",
  "seo-feed-analytics.spec.ts",
  "faza17d-capturi.spec.ts",
  "two-factor.spec.ts",
  // coada de imagini e comună: jobul eșuat de probă nu trebuie atins de alte fișiere
  "system-screens.spec.ts",
  // capturile Fazei 20c (rulează doar cu CAPTURE_DIR): pornesc comutatorul 2FA, comun întregii suite
  "faza20c-capturi.spec.ts",
  // schimbă aspectul (culorile adminului vin din el) și parcurge toate ecranele
  "admin-temelie.spec.ts",
  // numără comenzile din tot magazinul (Panoul și tabla) și le compară cu listele: rulează singure
  "admin-panou-comenzi.spec.ts",
  "admin-panou-comenzi-capturi.spec.ts",
  // toate ecranele de administrare, cu date din toate zonele și cu funcțiile opționale pornite
  "admin-ecrane.spec.ts",
  "admin-ecrane-capturi.spec.ts",
  // editorul de pe pagină: schimbă pagina de start și tema, comune întregii suite
  "page-editor.spec.ts",
  // editorul magazinului: publică texte, meniuri și antet, văzute pe orice pagină
  "store-editor.spec.ts",
];

export const orderFlowSpecPattern = new RegExp(
  `[\\\\/](?:${ORDER_FLOW_SPEC_FILES.map(escape).join("|")})$`,
);

/**
 * Cu `--no-deps` (jobul `e2e-isolated` din CI), Playwright nu mai așteaptă proiectul anterior: dacă rulează mai multe
 * proiecte, doar un singur lucrător le ține pe rând (`workers: 1` pe proiect nu oprește suprapunerea DINTRE proiecte).
 */
export function needsSingleWorker(argv: readonly string[]): boolean {
  if (!argv.includes("--no-deps")) return false;
  const selected = argv.filter((arg) => arg === "--project" || arg.startsWith("--project="));
  return selected.length !== 1;
}
