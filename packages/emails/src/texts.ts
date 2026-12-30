/**
 * Textele din emailurile către clienți pe care magazinul le poate schimba din administrare («Editor pe site» → «Antet, meniu,
 * subsol și texte», zonele «Emailuri»). Aici stau textele din cod; ce publică administratorul are prioritate, iar un text gol
 * revine la cel din cod. Variabilele se scriu `{nume}`.
 *
 * Ce NU e aici, intenționat, rămâne scris în cod și nu se poate schimba: informațiile cerute de lege (comerciantul, retragerea,
 * garanția, reclamațiile, acordul pentru conținutul digital, confirmarea declarației de retragere, termenul de executare),
 * etichetele de preț (TVA, total, sumă de plată), dezabonarea și acordurile, condițiile legale ale voucherului și emailurile
 * interne. Subiectul și textul de început al fiecărui șablon se schimbă din «Șabloane email».
 */

import { roForm } from "./messages";

export type EmailTextGroup = "emailOrder" | "emailAfterSale" | "emailAccount";

export interface EmailTextDefinition {
  group: EmailTextGroup;
  original: string;
  vars: readonly string[];
  /** Când se folosește forma, la textele cu mai multe forme; `""` la forma unică. */
  variant: string;
}

const define =
  (group: EmailTextGroup) =>
  (original: string, ...vars: string[]): EmailTextDefinition => ({
    group,
    original,
    vars,
    variant: "",
  });

const order = define("emailOrder");
const after = define("emailAfterSale");
const account = define("emailAccount");

const form = (group: EmailTextGroup, original: string, variant: string): EmailTextDefinition => ({
  group,
  original,
  vars: ["numar"],
  variant,
});

const ONE = "pentru 1";
const FEW = "pentru 2–19";
const MANY = "de la 20 în sus («de»)";

export const EMAIL_TEXTS = {
  // comune
  "email.common.greeting": account("Bună, {nume},", "nume"),
  "email.common.greetingNoName": account("Bună,"),
  "email.common.sentBy": account("Mesaj trimis automat de {magazin}.", "magazin"),
  "email.common.linkFallback": account(
    "Dacă butonul nu funcționează, copiază acest link în browser:",
  ),
  "email.common.ignoreNotice": account(
    "Dacă nu ai cerut tu acest mesaj, îl poți ignora în siguranță.",
  ),
  "email.common.linkValidity": account(
    "Linkul este valabil {durata} și poate fi folosit o singură dată.",
    "durata",
  ),

  // numere cu unitate
  "email.unit.hour#one": form("emailAccount", "{numar} oră", ONE),
  "email.unit.hour#few": form("emailAccount", "{numar} ore", FEW),
  "email.unit.hour#many": form("emailAccount", "{numar} de ore", MANY),
  "email.unit.minute#one": form("emailAccount", "{numar} minut", ONE),
  "email.unit.minute#few": form("emailAccount", "{numar} minute", FEW),
  "email.unit.minute#many": form("emailAccount", "{numar} de minute", MANY),
  "email.unit.day#one": form("emailOrder", "{numar} zi", ONE),
  "email.unit.day#few": form("emailOrder", "{numar} zile", FEW),
  "email.unit.day#many": form("emailOrder", "{numar} de zile", MANY),
  "email.unit.point#one": form("emailOrder", "{numar} punct", ONE),
  "email.unit.point#few": form("emailOrder", "{numar} puncte", FEW),
  "email.unit.point#many": form("emailOrder", "{numar} de puncte", MANY),

  // cont
  "email.verify.subject": account("Confirmă adresa de email – {magazin}", "magazin"),
  "email.verify.preview": account("Confirmă adresa de email ca să-ți activezi contul."),
  "email.verify.heading": account("Confirmă adresa de email"),
  "email.verify.intro": account(
    "Ți-ai creat un cont la {magazin}. Confirmă adresa de email ca să-l poți folosi.",
    "magazin",
  ),
  "email.verify.button": account("Confirmă adresa de email"),
  "email.twoFactor.subject": account("Autentificare blocată temporar – {magazin}", "magazin"),
  "email.twoFactor.preview": account(
    "Au fost introduse mai multe coduri greșite pentru contul tău.",
  ),
  "email.twoFactor.heading": account("Autentificare blocată temporar"),
  "email.twoFactor.intro": account(
    "Cineva a introdus parola contului tău de la {magazin} și apoi mai multe coduri de verificare greșite.",
    "magazin",
  ),
  "email.twoFactor.locked": account(
    "Contul este blocat pentru {durata}. Dacă ai fost tu, așteaptă și încearcă din nou.",
    "durata",
  ),
  "email.twoFactor.notYou": account(
    "Dacă nu ai fost tu, parola ta este cunoscută de altcineva: schimb-o acum.",
  ),
  "email.twoFactor.button": account("Schimbă parola"),
  "email.twoFactor.ignoreNotice": account(
    "Nimeni nu a intrat în cont: codul de verificare nu a fost ghicit.",
  ),
  "email.reset.subject": account("Resetarea parolei – {magazin}", "magazin"),
  "email.reset.preview": account("Ai cerut resetarea parolei."),
  "email.reset.heading": account("Resetează parola"),
  "email.reset.intro": account(
    "Am primit o cerere de resetare a parolei pentru contul tău de la {magazin}.",
    "magazin",
  ),
  "email.reset.button": account("Alege o parolă nouă"),
  "email.reset.afterNotice": account(
    "După schimbare, vei fi deconectat de pe toate dispozitivele.",
  ),
  "email.backInStock.subject": account(
    "{magazin}: {produs} e din nou în stoc",
    "magazin",
    "produs",
  ),
  "email.backInStock.preview": account("{produs} e din nou în stoc.", "produs"),
  "email.backInStock.heading": account("Produsul e din nou în stoc"),
  "email.backInStock.intro": account(
    "Produsul pe care îl așteptai, {produs}, este din nou disponibil.",
    "produs",
  ),
  "email.backInStock.introVariant": account(
    "Produsul pe care îl așteptai, {produs} ({varianta}), este din nou disponibil.",
    "produs",
    "varianta",
  ),
  "email.backInStock.button": account("Vezi produsul"),

  // butoane
  "email.button.track": order("Urmărește comanda"),
  "email.button.view": order("Vezi comanda"),
  "email.button.digital": order("Deschide produsele mele digitale"),
  "email.button.retryPayment": order("Reîncearcă plata"),
  "email.button.offer": order("Vezi oferta și plătește"),
  "email.button.shop": after("Mergi la magazin"),
  "email.button.points": after("Vezi punctele tale"),
  "email.button.cart": after("Înapoi la coș"),
  "email.button.review": after("Scrie o recenzie"),
  "email.button.return": after("Vezi returul"),

  // tabelul comenzii și «Plată și livrare»
  "email.block.order": order("Comanda ta"),
  "email.row.products": order("Produse"),
  "email.row.pointsDiscount": order("Reducere din puncte de loialitate"),
  "email.row.shipping": order("Livrare"),
  "email.row.codFee": order("Taxă de ramburs"),
  "email.row.voucherRemaining": order("Sold rămas pe voucher"),
  "email.block.paymentDelivery": order("Plată și livrare"),
  "email.row.paymentMethod": order("Modalitate de plată"),
  "email.row.transport": order("Transport"),
  "email.row.pickupHours": order("Program de ridicare"),
  "email.loyalty.used": order("La această comandă ai folosit {puncte} de loialitate.", "puncte"),
  "email.loyalty.earn": order(
    "Pentru această comandă vei primi {puncte}, după încheierea perioadei de retur.",
    "puncte",
  ),
  "email.digital.title": order("Produse digitale"),
  "email.digital.afterDelivery": order(
    "Plata se face la livrare: accesul la produsele digitale se activează după livrarea confirmată a coletului, nu la plata către curier. Te anunțăm printr-un email când accesul e gata.",
  ),
  "email.digital.afterPayment": order(
    "Accesul la produsele digitale se activează după confirmarea plății. Te anunțăm printr-un email când e gata; îl găsești în contul tău, la «Produsele mele digitale».",
  ),

  // șabloane anume
  "email.proforma.title": order("Datele de plată"),
  "email.proforma.beneficiary": order("Beneficiar"),
  "email.proforma.iban": order("IBAN"),
  "email.proforma.bank": order("Banca"),
  "email.proforma.reference": order("Detalii plată"),
  "email.proforma.referenceValue": order("Comanda {numar}", "numar"),
  "email.proforma.deadline": order("Termen"),
  "email.paymentFailed.note": order("După termen, comanda se anulează automat."),
  "email.shipped.title": order("Urmărirea coletului"),
  "email.shipped.carrier": order("Curier"),
  "email.shipped.awb": order("AWB"),
  "email.refundPending.note": order(
    "Te anunțăm printr-un email separat când rambursarea este confirmată. În unele cazuri rambursarea cere o acțiune manuală din partea noastră; nu trebuie să faci nimic.",
  ),
  "email.offer.note": order(
    "Oferta este valabilă până la {expira}. Linkul este personal: nu îl da mai departe. Comanda se creează abia când plătești.",
    "expira",
  ),

  // texte compuse din datele comenzii
  "email.ctx.paymentCod": order("Ramburs"),
  "email.ctx.paymentCodPickup": order("Ramburs (în magazin, la ridicare)"),
  "email.ctx.paymentBankTransfer": order("Transfer bancar"),
  "email.ctx.paymentCard": order("Card online"),
  "email.ctx.paymentVoucher": order("Voucher cadou"),
  "email.ctx.noteCod": order("Plătești curierului la primirea coletului"),
  "email.ctx.noteCodPickup": order("Plătești în magazin la ridicare"),
  "email.ctx.noteCodPallet": order("Plata la livrare doar cu cardul; curierul nu acceptă numerar"),
  "email.ctx.shippingFree": order("Gratuit"),
  "email.ctx.couponLine": order("Reducere cupon {cod}", "cod"),
  "email.ctx.voucherLine": order("Voucher cadou …{cifre}", "cifre"),
  "email.ctx.headingCourier": order("Livrare în"),
  "email.ctx.headingPickup": order("{transport} de la", "transport"),
  "email.ctx.headingDigital": order("Livrare"),
  "email.ctx.deliveryDigital": order("Produsele digitale se primesc în contul tău, fără transport"),
  "email.ctx.deliveryGiftVoucher": order(
    "Voucherul cadou se trimite pe email destinatarului, după confirmarea plății, fără transport",
  ),
  "email.ctx.pickupNoAddress": order("adresa magazinului"),
  "email.ctx.noDestination": order("adresa indicată de tine"),
  "email.ctx.term": order("aproximativ {zile}", "zile"),
  "email.ctx.termLongest": order(
    "aproximativ {zile} (toată comanda odată, cel mai lung termen)",
    "zile",
  ),
  "email.ctx.cancelAutoBankTransfer": order("Termenul de plată prin transfer bancar a expirat"),
  "email.ctx.cancelAutoCard": order("Fereastra de plată cu cardul a expirat"),
  "email.ctx.cancelAutoCod": order("Comanda nu a mai putut fi onorată"),
  "email.ctx.cancelAuto": order("Comanda a fost anulată automat"),
  "email.ctx.cancelled": order("Comanda a fost anulată"),
  "email.ctx.cancelledPaidNote": order(
    "Ai plătit această comandă: te anunțăm printr-un email separat când rambursarea este confirmată.",
  ),

  // vouchere, retururi, marketing
  "email.voucher.title": after("Voucherul tău"),
  "email.voucher.code": after("Cod"),
  "email.voucher.value": after("Valoare"),
  "email.voucher.validUntil": after("Valabil până la"),
  "email.voucher.message": after("Mesajul care îl însoțește"),
  "email.voucher.howTo": after("Scrie codul la finalizarea comenzii, la «Ai un voucher cadou?»."),
  "email.voucher.keep": after(
    "Păstrează acest email și nu da codul mai departe decât cui vrei să îl folosească.",
  ),
  "email.voucher.row": after("Voucher"),
  "email.voucher.onlyRecipient": after("Codul întreg ajunge doar la destinatar."),
  "email.voucher.codeInFirstEmail": after("Codul întreg e în emailul cu care ai primit voucherul."),
  "email.voucher.questions": after("Dacă ai întrebări, scrie-ne."),
  "email.return.title": after("Detalii pentru retur"),
  "email.return.sendTo": after("Trimite produsele la"),
  "email.return.awb": after("AWB de retur"),
  "email.return.carrier": after("Curier"),
  "email.return.tracking": after("Urmărire"),
  "email.return.pointsBack": after(
    "Partea plătită cu puncte de loialitate pentru produsele returnate s-a întors în contul tău ca puncte.",
  ),
  "email.return.packing": after(
    "Împachetează produsele în ambalajul original, dacă îl ai, și include o copie a facturii sau numărul comenzii.",
  ),
  "email.cart.items": after("În coș ai: {produse}.", "produse"),
  "email.review.items": after("Produse pe care le poți evalua: {produse}.", "produse"),
  "email.coupon.title": after("Codul tău de reducere"),
  "email.coupon.code": after("Cod"),
  "email.coupon.discount": after("Reducere"),
  "email.coupon.validUntil": after("Valabil până la"),
  "email.coupon.conditions": after(
    "Codul se poate folosi o singură dată, doar la prima comandă. Scrie-l la finalizarea comenzii, la «Ai un cupon?». Nu îl da mai departe.",
  ),
  "email.coupon.conditionsMin": after(
    "Codul se poate folosi o singură dată, doar la prima comandă, pentru produse de minimum {minim}. Scrie-l la finalizarea comenzii, la «Ai un cupon?». Nu îl da mai departe.",
    "minim",
  ),
} satisfies Record<string, EmailTextDefinition>;

export type EmailTextKey = keyof typeof EMAIL_TEXTS;

/** Ce a publicat administratorul (cheie → text). Cheile necunoscute de aici se ignoră. */
export type EmailTextOverrides = Readonly<Record<string, string>>;

export type CountUnit = "hour" | "minute" | "day" | "point";

export interface EmailTexts {
  (key: EmailTextKey, values?: Readonly<Record<string, string>>): string;
  /** «1 zi», «7 zile», «20 de zile». */
  count(unit: CountUnit, amount: number): string;
  /** Textul publicat pentru o cheie oarecare (titlurile șabloanelor), dacă există. */
  published(key: string): string | undefined;
}

const VARIABLE = /\{([A-Za-z][A-Za-z0-9_]*)\}/g;

const fill = (template: string, values: Readonly<Record<string, string>>): string =>
  // funcție în loc de șir: «$&» dintr-o valoare rămâne text
  template.replace(VARIABLE, (whole, name: string) => values[name] ?? whole);

export function emailTexts(overrides: EmailTextOverrides = {}): EmailTexts {
  const published = (key: string): string | undefined => {
    const value = Object.hasOwn(overrides, key) ? overrides[key] : undefined;
    return value !== undefined && value.trim() !== "" ? value : undefined;
  };
  const read = (key: EmailTextKey, values: Readonly<Record<string, string>> = {}): string =>
    fill(published(key) ?? EMAIL_TEXTS[key].original, values);
  const count = (unit: CountUnit, amount: number): string =>
    read(`email.unit.${unit}#${roForm(amount)}`, { numar: amount.toLocaleString("ro-RO") });
  return Object.assign(read, { count, published });
}
