import { randomBytes } from "node:crypto";
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  clearE2eSetting,
  enableE2eLoyalty,
  disableE2eLoyalty,
  insertE2eInterruptedImport,
  insertE2eMedia,
  removeE2e16c,
  removeE2eAdminExtras,
  removeE2eAttributes,
  removeE2eCarts,
  removeE2eDiscounts,
  removeE2eDiagrams,
  removeE2eImports,
  removeE2eLoyaltyAccounts,
  removeE2eOrders,
  removeE2eProducts,
  removeE2eCustomerGroups,
  removeE2eReviewsOfProducts,
  removeE2eNewsletter,
  seedE2e16cCaptures,
  seedE2eAccountOrder,
  seedE2eAdminExtras,
  seedE2eBoardOrders,
  seedE2eBrandList,
  seedE2eAttributeList,
  seedE2eCartProduct,
  seedE2eCatalogRefs,
  seedE2eCategoryTree,
  seedE2eCustomerGroup,
  seedE2eDiagramWithHotspot,
  seedE2eDigitalOrder,
  seedE2eDigitalProduct,
  seedE2eDiscount,
  seedE2eProducts,
  seedE2eReview,
  seedE2eStaleOffer,
  seedE2eSubscriber,
  setE2eFeatureFlag,
  setE2eSetting,
  fillE2eLegalDraft,
  removeE2eLegalVersions,
  removeE2eWithdrawals,
} from "../../packages/core/test/e2e-support";
import { createAccount, login, type Account } from "./card-flow";

/**
 * Toate ecranele de administrare, cu date de probă (mini-faza `admin-ecrane`): aceeași listă pentru testele de pe toate
 * ecranele și pentru capturile de autorevizuire. Fiecare ecran static e scris aici; paginile de detaliu se găsesc din
 * lista lor (prima legătură care se potrivește), deci un ecran care nu mai e accesibil din listă face testul să pice.
 */
export interface AdminScreen {
  /** Numele fișierului de captură. */
  name: string;
  path: string;
}

const FEATURES = [
  "blog",
  "faq",
  "reviews",
  "wishlist",
  "vouchers",
  "partsDiagrams",
  "installationRequests",
  "newsletter",
  "abandonedCart",
  "merchantFeed",
  "analytics",
  "portfolio",
  "multiWarehouse",
] as const;

/** Ecranele fără identificator în adresă. */
export const STATIC_SCREENS: readonly string[] = [
  "/admin",
  // Comenzi
  "/admin/comenzi",
  "/admin/comenzi/oferte",
  "/admin/comenzi/oferte/nou",
  "/admin/comenzi/expedieri",
  "/admin/comenzi/retururi",
  "/admin/comenzi/retururi/motive",
  "/admin/comenzi/retrageri",
  "/admin/comenzi/cereri-instalare",
  "/admin/comenzi/digital",
  // Bani
  "/admin/comenzi/plati",
  "/admin/comenzi/rambursuri",
  "/admin/comenzi/facturi",
  "/admin/comenzi/fara-factura",
  // Produse
  "/admin/produse",
  "/admin/produse/nou",
  "/admin/produse/import",
  "/admin/produse/import/istoric",
  "/admin/produse/categorii",
  "/admin/produse/colectii",
  "/admin/produse/colectii/nou",
  "/admin/produse/branduri",
  "/admin/produse/atribute",
  "/admin/produse/unitati-de-masura",
  "/admin/produse/fise-explodate",
  "/admin/produse/stoc",
  "/admin/produse/stoc/sincronizare",
  "/admin/produse/depozite",
  "/admin/produse/import-nir",
  // Clienți
  "/admin/clienti",
  "/admin/clienti/grupuri",
  "/admin/clienti/puncte",
  "/admin/clienti/vouchere",
  "/admin/continut/mesaje",
  "/admin/marketing/recenzii",
  "/admin/marketing/recenzii/setari",
  // Promovare
  "/admin/marketing/reduceri",
  "/admin/marketing/reduceri/nou",
  "/admin/marketing/reduceri/generator",
  "/admin/marketing/abonati",
  "/admin/marketing/abonati/setari",
  "/admin/marketing/cos-abandonat",
  "/admin/marketing/feed-merchant",
  "/admin/marketing/feed-merchant/excluse",
  "/admin/marketing/feed-merchant/categorii",
  "/admin/marketing/feed-merchant/avertizari",
  "/admin/marketing/feed-merchant/setari",
  "/admin/marketing/analytics",
  "/admin/marketing/audit-seo",
  // Magazinul meu
  "/admin/setari/aspect",
  "/admin/continut/pagini",
  "/admin/continut/pagini/nou",
  "/admin/continut/meniuri",
  "/admin/continut/blocuri",
  "/admin/continut/bannere",
  "/admin/continut/bannere/nou",
  "/admin/continut/blog",
  "/admin/continut/blog/nou",
  "/admin/continut/blog/categorii",
  "/admin/continut/lucrari",
  "/admin/continut/lucrari/nou",
  "/admin/continut/lucrari/tipuri",
  "/admin/continut/intrebari-frecvente",
  "/admin/continut/intrebari-frecvente/nou",
  "/admin/continut/pagini-legale",
  "/admin/continut/incarcare",
  "/admin/media",
  // Rapoarte
  "/admin/rapoarte/vanzari",
  "/admin/clienti/vanzari",
  "/admin/rapoarte/stoc",
  "/admin/rapoarte/retururi",
  "/admin/rapoarte/reduceri",
  "/admin/rapoarte/tva",
  "/admin/rapoarte/clienti",
  "/admin/rapoarte/colete-intarziate",
  "/admin/clienti/puncte/datorie",
  "/admin/clienti/vouchere/datorie",
  "/admin/rapoarte/programate",
  // Setări
  "/admin/setari/firma",
  "/admin/setari/functii",
  "/admin/setari/date-demo",
  "/admin/setari/cos",
  "/admin/setari/livrare",
  "/admin/setari/paleti",
  "/admin/setari/curieri",
  "/admin/setari/livrare-digitala",
  "/admin/setari/plati",
  "/admin/setari/facturare",
  "/admin/setari/puncte",
  "/admin/setari/vouchere",
  "/admin/setari/email",
  "/admin/comenzi/sabloane-email",
  "/admin/setari/utilizatori",
  "/admin/setari/roluri",
  "/admin/setari/roluri/nou",
  "/admin/setari/securitate",
  "/admin/jurnal",
  "/admin/setari/mentenanta",
  "/admin/sistem/actualizari",
  "/admin/sistem/cozi",
  // în afara meniului
  "/admin/contul-meu",
  "/admin/acces-interzis",
  "/admin/nu-exista-pagina-asta",
];

/** Lista → tiparul paginii de detaliu care trebuie să existe în ea. */
const DETAILS: readonly (readonly [string, RegExp])[] = [
  [
    "/admin/comenzi?vedere=tabel",
    /^\/admin\/comenzi\/(?!plati|retururi|oferte|facturi|retrageri|expedieri|rambursuri|fara-factura|sabloane-email|cereri-instalare|digital)[\w-]+$/,
  ],
  ["/admin/comenzi/oferte", /^\/admin\/comenzi\/oferte\/(?!nou)[\w-]+$/],
  ["/admin/comenzi/plati?vedere=toate", /^\/admin\/comenzi\/plati\/[\w-]+$/],
  ["/admin/comenzi/retururi", /^\/admin\/comenzi\/retururi\/(?!motive)[\w-]+$/],
  ["/admin/comenzi/retrageri", /^\/admin\/comenzi\/retrageri\/[\w-]+$/],
  ["/admin/comenzi/sabloane-email", /^\/admin\/comenzi\/sabloane-email\/[\w.-]+$/],
  [
    "/admin/produse",
    /^\/admin\/produse\/(?!nou$|import|categorii|colectii|branduri|atribute|unitati|fise|stoc|depozite)[\w-]+$/,
  ],
  ["/admin/produse/colectii", /^\/admin\/produse\/colectii\/(?!nou)[\w-]+$/],
  ["/admin/produse/fise-explodate", /^\/admin\/produse\/fise-explodate\/[\w-]+$/],
  ["/admin/produse/stoc", /^\/admin\/produse\/stoc\/(?!sincronizare)[\w-]+$/],
  ["/admin/produse/import/istoric", /^\/admin\/produse\/import\/istoric\/[\w-]+$/],
  ["/admin/clienti/puncte", /^\/admin\/clienti\/puncte\/(?!datorie)[\w-]+$/],
  ["/admin/clienti/vouchere", /^\/admin\/clienti\/vouchere\/(?!datorie)[\w-]+$/],
  ["/admin/continut/mesaje", /^\/admin\/continut\/mesaje\/[\w-]+$/],
  ["/admin/marketing/recenzii", /^\/admin\/marketing\/recenzii\/(?!setari)[\w-]+$/],
  ["/admin/marketing/reduceri", /^\/admin\/marketing\/reduceri\/(?!nou|generator)[\w-]+$/],
  ["/admin/continut/pagini", /^\/admin\/continut\/pagini\/(?!nou)[\w-]+$/],
  ["/admin/continut/bannere", /^\/admin\/continut\/bannere\/(?!nou)[\w-]+$/],
  ["/admin/continut/blog", /^\/admin\/continut\/blog\/(?!nou|categorii)[\w-]+$/],
  ["/admin/continut/lucrari", /^\/admin\/continut\/lucrari\/(?!nou|tipuri)[\w-]+$/],
  [
    "/admin/continut/intrebari-frecvente",
    /^\/admin\/continut\/intrebari-frecvente\/(?!nou)[\w-]+$/,
  ],
  ["/admin/continut/pagini-legale", /^\/admin\/continut\/pagini-legale\/[\w-]+$/],
  ["/admin/continut/pagini-legale/terms", /^\/admin\/continut\/pagini-legale\/terms\/[\w-]+$/],
  ["/admin/setari/roluri", /^\/admin\/setari\/roluri\/(?!nou)[\w-]+$/],
  ["/admin/jurnal", /^\/admin\/jurnal\/[\w-]+$/],
];

/** Eticheta datelor de probă ale acestei rulări: cine seamănă șterge doar ce e al lui. */
const tag = randomBytes(3).toString("hex");
export const adminScreensTag = tag;

export const screenName = (path: string): string =>
  path
    .replace(/^\/admin\/?/, "")
    .replace(/\?.*$/, "")
    .replaceAll("/", "-") || "acasa";

export interface SeededAdmin {
  owner: Account;
  client: Account;
  screens: AdminScreen[];
}

async function signedInPage(browser: Browser, baseURL: string, account: Account, next: string) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await login(page, account, next);
  return { context, page };
}

/** Cererea de retur, din contul clientului, pe o comandă livrată. */
async function requestReturn(page: Page, orderId: string): Promise<void> {
  await page.goto(`/cont/retururi/nou?comanda=${orderId}`);
  const line = page.locator("[data-return-line]").first();
  await line.getByRole("checkbox").check();
  await line.getByLabel(/Cantitate/).fill("1");
  await line.getByLabel("Motivul").selectOption("defective");
  await page.getByRole("button", { name: "Trimite cererea de retur" }).click();
  await page.locator("[data-return-confirm]").click();
  await page.waitForURL(/\/cont\/retururi\/(?!nou)[a-z0-9]+$/);
}

export async function seedAdminScreens(input: {
  request: APIRequestContext;
  browser: Browser;
  baseURL: string;
}): Promise<SeededAdmin> {
  const { request, browser, baseURL } = input;
  for (const feature of FEATURES) await setE2eFeatureFlag(feature, true);
  await enableE2eLoyalty();
  // Ecranele «Feed Merchant» construiesc feedul, iar serverul îl ține în memorie `feed.cacheMinutes`, pe cheia setărilor:
  // cu un plafon propriu, feedul de aici (fără produse eligibile) nu mai e servit specurilor care rulează după.
  await setE2eSetting("feed.maxPriceMinor", 999_000_000);

  const owner = await createAccount(request, baseURL, "owner");
  const client = await createAccount(request, baseURL, "");

  const product = await seedE2eCartProduct(tag, "ecrane", { price: 19_900 });
  await seedE2eProducts(tag, 24);
  await seedE2eCatalogRefs(tag);
  await seedE2eBrandList(tag, [
    `Brand unu ${tag}`,
    `Brand doi cu un nume mai lung ${tag}`,
    `Brand trei ${tag}`,
  ]);
  await seedE2eCategoryTree(tag, [
    {
      name: `Pompe și filtrare ${tag}`,
      children: [`Pompe de recirculare ${tag}`, `Filtre ${tag}`],
    },
    { name: `Încălzire ${tag}` },
  ]);
  await seedE2eAttributeList(tag);
  await seedE2eBoardOrders({ tag, variantSku: product.sku, unitPriceMinor: 19_900 });
  const delivered = await seedE2eAccountOrder({
    tag,
    key: "livrata",
    customerEmail: client.email,
    variantSku: product.sku,
    unitPriceMinor: 19_900,
    deliveredDaysAgo: 3,
  });
  const digital = await seedE2eDigitalProduct(tag, "curs", { maxDownloads: 5 });
  await seedE2eDigitalOrder({
    tag,
    key: "digital",
    customerEmail: client.email,
    product: digital,
    granted: true,
  });
  await seedE2eStaleOffer(tag, product);
  await seedE2eCustomerGroup(tag, "partener", { pricingType: "cost_plus", markupBps: 1200 });
  await seedE2eDiscount(tag, "toamna", { type: "percent", percentBps: 1000 });
  await seedE2eSubscriber(`abonat-${tag}@e2e-comanda.invalid`, "confirmed");
  await seedE2eReview({
    productSlug: product.slug,
    customerEmail: client.email,
    rating: 4,
    title: "Se montează ușor",
    body: "Pompa merge liniștit și se montează ușor.",
    status: "pending",
  });
  await seedE2eDiagramWithHotspot(owner.email, product.slug, `Pompă — ansamblu ${tag}`);
  await insertE2eInterruptedImport(owner.email, `produse-${tag}.csv`, 40, 120);
  const media = await insertE2eMedia(owner.email, { name: `ecran-${tag}.jpg`, status: "ready" });
  await seedE2e16cCaptures(tag, media, []);
  await seedE2eAdminExtras(tag, client.email);

  // cererea de retur și declarația de retragere, prin fluxurile publice
  const shopper = await signedInPage(browser, baseURL, client, "/cont");
  await requestReturn(shopper.page, delivered.orderId);
  await shopper.context.close();
  const visitor = await browser.newContext({ baseURL });
  const form = await visitor.newPage();
  await form.goto(`/retragere?comanda=${delivered.orderNumber}`);
  await form.getByLabel("Nume și prenume").fill("Ana Santinelă");
  await form.getByLabel("Email pentru confirmare").fill(`retragere-${tag}@e2e-comanda.invalid`);
  await form.getByRole("button", { name: "Continuă" }).click();
  await form.getByRole("button", { name: "Confirmați retragerea" }).click();
  await expect(form.locator("[data-withdrawal-done]")).toBeVisible();
  await visitor.close();

  const staff = await signedInPage(browser, baseURL, owner, "/admin");
  // o ciornă de «Termeni», ca ecranul unei versiuni să aibă ce arăta
  await staff.page.goto("/admin/continut/pagini-legale/terms");
  await staff.page.getByRole("button", { name: "Generează ciornă" }).click();
  await expect(staff.page.getByRole("button", { name: "Salvează ciorna" })).toBeVisible();
  await fillE2eLegalDraft("terms", "Text de probă pentru ecranele de administrare.");
  // publicată prin ecran (revizuire, apoi publicare), ca fișa unei versiuni să aibă o adresă
  await staff.page.reload();
  await staff.page.getByRole("button", { name: "Marchează ca revizuit juridic" }).click();
  const review = staff.page.getByRole("dialog", { name: "Marchează ca revizuit juridic" });
  await review.getByLabel("Cine a revizuit sau o notă").fill("Avocat de probă");
  await review.getByRole("button", { name: "Marchează revizuită" }).click();
  await expect(review).toBeHidden();
  await staff.page.getByRole("button", { name: "Publică versiunea", exact: true }).click();
  const publish = staff.page.getByRole("dialog", { name: "Publică versiunea 1" });
  await publish.getByLabel("Ce s-a schimbat (nu apare public)").fill("Prima versiune");
  await publish.getByRole("button", { name: "Publică versiunea 1" }).click();
  await expect(staff.page.locator('[data-legal-version="1"] a')).toBeVisible();
  const screens: AdminScreen[] = STATIC_SCREENS.map((path) => ({ name: screenName(path), path }));
  const missing: string[] = [];
  for (const [list, pattern] of DETAILS) {
    await staff.page.goto(list);
    const found = await staff.page
      .locator("main a[href^='/admin/']")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    const path = found
      .map((href) => href.split(/[?#]/)[0] ?? "")
      .find((href) => pattern.test(href));
    if (!path) missing.push(list);
    else screens.push({ name: `${screenName(list)}--detaliu`, path });
  }
  await staff.context.close();
  expect(missing, "liste fără nicio legătură spre detaliu").toEqual([]);
  return { owner, client, screens };
}

export async function removeAdminScreens(): Promise<void> {
  await removeE2eDiagrams();
  await removeE2eImports();
  await removeE2eLoyaltyAccounts();
  await removeE2e16c(tag);
  await removeE2eAdminExtras(tag);
  await removeE2eLegalVersions();
  await removeE2eWithdrawals(tag);
  await removeE2eDiscounts({ tag });
  await removeE2eNewsletter({ tag });
  await removeE2eOrders({ tag });
  await removeE2eCarts();
  await removeE2eReviewsOfProducts([`e2e-cos-${tag}-ecrane`]);
  await removeE2eProducts();
  // După produse: valorile atributelor sunt legate de ele.
  await removeE2eAttributes();
  await removeE2eCustomerGroups(tag);
  await disableE2eLoyalty();
  await clearE2eSetting("feed.maxPriceMinor");
  for (const feature of FEATURES) await setE2eFeatureFlag(feature, false);
}
