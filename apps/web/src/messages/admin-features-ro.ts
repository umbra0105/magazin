import type { FeatureKey, ImpactCode, NoticeCode } from "@ecom/core";

/**
 * Textele ecranului «Setări» → «Funcții» (mini-faza `functii-optionale`), pe limba unui om care nu programează: ce apare când
 * funcția e pornită, ce mai are de configurat și unde, ce se întâmplă la oprire. Ce spune aici trebuie să fie adevărat în cod.
 */
export interface FeatureHelp {
  appears: string;
  configure: string;
  links: ReadonlyArray<{ href: string; label: string }>;
  off: string;
}

const count = (value: number, one: string, many: string): string => {
  if (value === 1) return `un ${one}`;
  const last = value % 100;
  // româna cere «de» de la 20 în sus (și la 100, 120…)
  return `${value}${last === 0 || last >= 20 ? " de" : ""} ${many}`;
};
const countFeminine = (value: number, one: string, many: string): string =>
  value === 1 ? `o ${one}` : count(value, one, many);

const features: Record<FeatureKey, FeatureHelp> = {
  blog: {
    appears: "Pagina «Blog» a magazinului (adresa /blog), cu articolele publicate.",
    configure:
      "Scrie articolele în «Magazinul meu» → «Blog». Legătura spre blog nu apare singură în meniul magazinului: adaug-o, cu adresa /blog, în «Magazinul meu» → «Meniuri».",
    links: [
      { href: "/admin/continut/blog", label: "Articole" },
      { href: "/admin/continut/meniuri", label: "Meniuri" },
    ],
    off: "Pagina blogului nu mai există, iar legăturile spre ea dispar din meniuri și din harta site-ului. Articolele rămân salvate.",
  },
  reviews: {
    appears:
      "Recenziile aprobate și nota medie pe pagina produsului și în liste. În contul clientului apare «Recenziile mele», unde scrie recenzii pentru produsele primite.",
    configure:
      "Recenziile noi așteaptă aprobarea ta în «Clienți» → «Recenzii». După livrare, clientul primește implicit un email cu rugămintea de a lăsa o recenzie; pentru asta trebuie configurat serverul de email.",
    links: [
      { href: "/admin/marketing/recenzii", label: "Recenzii" },
      { href: "/admin/marketing/recenzii/setari", label: "Setări recenzii" },
      { href: "/admin/setari/email", label: "Server de email" },
    ],
    off: "Recenziile nu se mai văd în magazin și nu se mai trimit cererile de recenzie. Recenziile rămân salvate.",
  },
  wishlist: {
    appears:
      "Inima «Favorite» din antet și de la produse. Clientul cu cont își păstrează produsele preferate în «Favorite».",
    configure: "Nu mai e nimic de configurat.",
    links: [],
    off: "Favoritele dispar din magazin. Listele clienților rămân salvate și reapar la pornire.",
  },
  multiWarehouse: {
    appears:
      "Doar în administrare: ecranul «Depozite», alegerea depozitului în «Stoc» și mutarea stocului între depozite. Magazinul vinde în continuare numai din «Depozit principal».",
    configure: "Adaugă depozitele în «Produse» → «Depozite».",
    links: [{ href: "/admin/produse/depozite", label: "Depozite" }],
    off: "Vezi din nou un singur depozit. Stocul din celelalte depozite rămâne salvat, dar nu se mai vede.",
  },
  loyalty: {
    appears:
      "Punctele pe pagina produsului și în contul clientului, iar la finalizarea comenzii clientul le poate folosi ca reducere.",
    configure:
      "În «Setări» → «Puncte de loialitate» bifează «Programul de puncte este activ» și alege tratamentul TVA (cu contabilul). Fără tratamentul TVA, punctele se adună, dar nu se pot folosi.",
    links: [{ href: "/admin/setari/puncte", label: "Setări puncte" }],
    off: "Se poate opri numai când clienții nu mai au puncte neexpirate, puncte în așteptare sau comenzi neîncheiate cu puncte.",
  },
  vouchers: {
    appears:
      "Produsul «Voucher cadou», câmpul de voucher la finalizarea comenzii și «Voucherele mele» în contul clientului.",
    configure:
      "În «Setări» → «Vouchere cadou» alege tratamentul TVA (cu contabilul), salvează, apoi apasă «Activează vânzarea de vouchere». Codurile ajung la destinatar pe email, deci trebuie configurat serverul de email.",
    links: [
      { href: "/admin/setari/vouchere", label: "Setări vouchere" },
      { href: "/admin/setari/email", label: "Server de email" },
    ],
    off: "Se poate opri numai când nu mai există vouchere cu sold, vouchere cumpărate și neemise sau comenzi neîncheiate cu voucher. Dacă vrei să oprești doar vânzarea, pune produsul «Voucher cadou» pe «Ciornă» («Setări vouchere» → «Deschide produsul «Voucher cadou»»): voucherele deja emise rămân folosibile.",
  },
  partsDiagrams: {
    appears:
      "Pe pagina produsului, desenul cu piesele de schimb, din care clientul alege piesa de care are nevoie.",
    configure:
      "Încarcă desenele și leagă piesele în «Produse» → «Fișe explodate», apoi atașează fișa produsului.",
    links: [{ href: "/admin/produse/fise-explodate", label: "Fișe explodate" }],
    off: "Desenele nu se mai văd în magazin și nici în administrare. Rămân salvate.",
  },
  installationRequests: {
    appears:
      "Ecranul «Cereri de instalare» și filtrul de instalare din comenzi, ca să urmărești cine a cerut ofertă. Atenție: bifa «ofertă pentru instalare» de la finalizarea comenzii apare și când funcția e oprită.",
    configure:
      "Urmărește cererile în «Comenzi» → «Cereri de instalare». Instalarea se ofertează și se facturează separat.",
    links: [{ href: "/admin/comenzi/cereri-instalare", label: "Cereri de instalare" }],
    off: "Ecranul de urmărire dispare. Cererile rămân pe comenzi, iar bifa de la finalizarea comenzii rămâne.",
  },
  faq: {
    appears: "Pagina «Întrebări frecvente» (adresa /intrebari-frecvente).",
    configure:
      "Scrie întrebările în «Magazinul meu» → «Întrebări frecvente». Legătura spre pagină nu apare singură în meniul magazinului: adaug-o, cu adresa /intrebari-frecvente, în «Magazinul meu» → «Meniuri».",
    links: [
      { href: "/admin/continut/intrebari-frecvente", label: "Întrebări frecvente" },
      { href: "/admin/continut/meniuri", label: "Meniuri" },
    ],
    off: "Pagina nu mai există, iar legăturile spre ea dispar din meniuri și din harta site-ului. Întrebările rămân salvate.",
  },
  newsletter: {
    appears:
      "Formularul de abonare din subsolul magazinului și bifa de abonare la finalizarea comenzii.",
    configure:
      "Configurează serverul de email: abonarea se confirmă printr-un email. La prima confirmare, abonatul primește implicit un cod de reducere de 10%; îl poți schimba sau opri în setările de abonați. Campaniile se trimit din altă aplicație, cu lista exportată.",
    links: [
      { href: "/admin/marketing/abonati", label: "Abonați" },
      { href: "/admin/marketing/abonati/setari", label: "Setări abonați" },
      { href: "/admin/setari/email", label: "Server de email" },
    ],
    off: "Nimeni nu se mai poate abona. Abonații rămân salvați, iar legătura de dezabonare din emailuri merge în continuare.",
  },
  abandonedCart: {
    appears:
      "Trei emailuri de amintire (implicit după 1 oră, 1 zi și 3 zile) către clienții cu cont, email confirmat și acord de marketing, care au lăsat produse în coș.",
    configure:
      "Configurează serverul de email și verifică intervalele în «Promovare» → «Coș abandonat».",
    links: [
      { href: "/admin/marketing/cos-abandonat", label: "Coș abandonat" },
      { href: "/admin/setari/email", label: "Server de email" },
    ],
    off: "Nu se mai trimit mementouri, nici cele aflate în coadă. Coșurile clienților nu se schimbă.",
  },
  merchantFeed: {
    appears:
      "Lista de produse pentru Google Merchant Center, la adresa /feed/google.xml a magazinului.",
    configure:
      "Potrivește categoriile în «Promovare» → «Feed Merchant», apoi adaugă adresa feed-ului în contul tău Google Merchant Center. Costul transportului se setează acolo.",
    links: [{ href: "/admin/marketing/feed-merchant", label: "Feed Merchant" }],
    off: "Adresa feed-ului nu mai răspunde. Dacă e adăugată în Google Merchant, produsele expiră acolo. Potrivirile de categorii rămân salvate.",
  },
  analytics: {
    appears:
      "Măsurarea vizitelor cu Google Analytics 4, încărcată numai după ce vizitatorul acceptă cookie-urile de analiză.",
    configure: "Pune ID-ul de măsurare (forma G-XXXXXXXXXX) în «Promovare» → «Analytics».",
    links: [{ href: "/admin/marketing/analytics", label: "Analytics" }],
    off: "Magazinul nu mai încarcă Google Analytics. ID-ul rămâne salvat.",
  },
  portfolio: {
    appears:
      "Pagina «Lucrări» a magazinului (adresa /lucrari), cu lucrările publicate, și ecranul «Magazinul meu» → «Lucrări».",
    configure:
      "Adaugă lucrările în «Magazinul meu» → «Lucrări». Legătura spre pagină nu apare singură în meniul magazinului: adaug-o, cu adresa /lucrari, în «Magazinul meu» → «Meniuri».",
    links: [
      { href: "/admin/continut/lucrari", label: "Lucrări" },
      { href: "/admin/continut/meniuri", label: "Meniuri" },
    ],
    off: "Paginile lucrărilor nu mai există, iar legăturile spre ele dispar din meniuri și din harta site-ului. Lucrările și fotografiile rămân salvate.",
  },
};

export interface ImpactNumbers {
  count: number;
  amount: string;
  points: number;
}

const points = (value: number): string => countFeminine(value, "punct", "puncte");

const blockers: Record<ImpactCode, (n: ImpactNumbers) => string> = {
  vouchers_balance: (n) =>
    `${count(n.count, "voucher", "vouchere")} cu sold neexpirat, în total ${n.amount}`,
  vouchers_to_issue: (n) =>
    `${count(n.count, "voucher cumpărat", "vouchere cumpărate")} și încă neemis(e), în total ${n.amount}`,
  voucher_orders_open: (n) =>
    `${countFeminine(n.count, "comandă neîncheiată", "comenzi neîncheiate")} plătite cu voucher, în total ${n.amount}`,
  points_balance: (n) =>
    `${count(n.count, "client", "clienți")} cu ${points(n.points)} neexpirate, în valoare de ${n.amount}`,
  points_pending: (n) =>
    `${points(n.points)} în așteptare, din ${countFeminine(n.count, "comandă", "comenzi")}`,
  points_orders_open: (n) =>
    `${countFeminine(n.count, "comandă neîncheiată", "comenzi neîncheiate")} în care s-au folosit ${points(n.points)}`,
};

const notices: Record<NoticeCode, (value: number) => string> = {
  blog_posts: (n) =>
    `${count(n, "articol publicat sau programat", "articole publicate sau programate")}`,
  faq_published: (n) => countFeminine(n, "întrebare publicată", "întrebări publicate"),
  reviews_approved: (n) => countFeminine(n, "recenzie aprobată", "recenzii aprobate"),
  reviews_pending: (n) =>
    countFeminine(n, "recenzie în așteptarea aprobării", "recenzii în așteptarea aprobării"),
  review_requests_queued: (n) =>
    countFeminine(n, "cerere de recenzie netrimisă", "cereri de recenzie netrimise"),
  wishlist_items: (n) => count(n, "produs salvat la favorite", "produse salvate la favorite"),
  warehouse_stock: (n) =>
    countFeminine(n, "poziție de stoc în alte depozite", "poziții de stoc în alte depozite"),
  parts_diagrams: (n) => countFeminine(n, "fișă explodată", "fișe explodate"),
  installation_open: (n) =>
    countFeminine(n, "cerere de instalare nerezolvată", "cereri de instalare nerezolvate"),
  newsletter_confirmed: (n) => count(n, "abonat confirmat", "abonați confirmați"),
  newsletter_pending: (n) => countFeminine(n, "abonare neconfirmată", "abonări neconfirmate"),
  cart_reminders_queued: (n) => count(n, "memento netrimis", "mementouri netrimise"),
  portfolio_published: (n) => countFeminine(n, "lucrare publicată", "lucrări publicate"),
};

export const adminFeaturesRo = {
  title: "Funcții",
  description:
    "Părțile opționale ale magazinului. Sunt oprite până le pornești. Oprirea nu șterge nimic.",
  features,
  appears: "Ce apare când e pornită",
  configure: "Ce mai ai de configurat",
  off: "Dacă o oprești",
  linksAfter: "Legăturile spre setările ei apar după ce o pornești.",
  toggle: "Pornită",
  toggleLabel: (name: string) => `Pornită: ${name}`,
  turnedOn: (name: string) => `Funcția «${name}» este pornită.`,
  turnedOff: (name: string) => `Funcția «${name}» este oprită.`,
  saving: "Se salvează…",
  failed: "Funcția nu s-a putut schimba. Reîncarcă pagina și încearcă din nou.",
  confirmTitle: (name: string) => `Oprești «${name}»?`,
  blockedTitle: (name: string) => `«${name}» nu se poate opri acum`,
  blockedIntro: "Clienții ar pierde bani sau drepturi. Există încă:",
  noticesIntro: "Rămân salvate, dar nu se mai văd cât e oprită:",
  noImpact: "Nu există date active legate de funcție.",
  confirm: "Oprește funcția",
  cancel: "Renunță",
  close: "Închide",
  blockers,
  notices,
};
