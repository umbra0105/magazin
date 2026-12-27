import type { LegalTemplate } from "./engine";
import { activeNotes, commonNotes } from "./notes";

/** Termeni și condiții: ciorna. Faptele despre magazin vin din marcaje; restul rămâne «de completat». */
export const termsTemplate: LegalTemplate = {
  version: 2,
  notes: (facts) => [
    ...commonNotes(facts),
    ...activeNotes(facts),
    "Regulile despre coș, rezervare, produse «La comandă», ramburs și produse digitale sunt cele ale aplicației.",
  ],
  sections: [
    {
      title: "Cine vinde",
      blocks: [
        {
          p: "{{numeMagazin}} este un magazin online operat de {{denumireFirma}}, cu codul de identificare fiscală {{cui}}, numărul de la registrul comerțului {{regCom}} și sediul în {{sediu}}.",
        },
        {
          p: "Ne poți scrie la {{email}} sau ne poți suna la {{telefon}}. Program: {{programContact}}.",
        },
      ],
    },
    {
      title: "Unde vindem",
      blocks: [{ p: "Vindem și livrăm doar în: {{tari}}." }],
    },
    {
      title: "Prețuri",
      blocks: [
        { p: "Prețurile sunt afișate în {{moneda}}." },
        {
          p: "Prețurile afișate includ TVA, la cota standard de {{cotaTva}}.",
          when: (f) => f.company.isVatPayer,
        },
        {
          p: "[de completat: mențiunea despre TVA pentru o firmă neplătitoare de TVA]",
          when: (f) => !f.company.isVatPayer,
        },
        { p: "Costul livrării se afișează înainte de plasarea comenzii." },
        {
          p: "Comenzile de cel puțin {{pragTransportGratuit}} pot avea transport gratuit pentru produsele eligibile.",
          when: (f) => f.freeShippingThresholdMinor !== null,
        },
      ],
    },
    {
      title: "Comanda",
      blocks: [
        {
          p: "Produsele puse în coș nu sunt rezervate până la plasarea comenzii sau inițierea plății.",
        },
        {
          p: "Poți comanda fără cont. Produsele digitale se cumpără doar dintr-un cont cu adresa de email confirmată.",
          when: (f) => f.guestCheckout,
        },
        { p: "Comanda se plasează dintr-un cont de client.", when: (f) => !f.guestCheckout },
        {
          p: "[de completat: momentul în care contractul se consideră încheiat, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Disponibilitate și produse «La comandă»",
      blocks: [
        {
          p: "Produsele marcate «La comandă» se aduc de la furnizor după comandă; termenul estimat este afișat pe pagina produsului.",
        },
        {
          p: "Într-o comandă cu mai multe produse, livrarea se face toată odată, la termenul cel mai lung.",
        },
        {
          p: "[de completat: ce se întâmplă dacă furnizorul nu mai poate livra, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Plata",
      blocks: [
        {
          list: [
            "Plata la livrare (ramburs), până la {{limitaRambursPf}} pentru persoane fizice și {{limitaRambursPj}} pentru persoane juridice. Rambursul nu se oferă la comenzile cu produse «La comandă» și nici la cele doar cu produse digitale.",
            {
              text: "Transfer bancar în contul {{iban}}, deschis la {{banca}}. Plata se face în cel mult {{zileTransfer}}; după acest termen rezervarea produselor expiră.",
              when: (f) => f.transfer !== null,
            },
            {
              text: "Card online, prin {{procesatorPlati}}. La inițierea plății produsele se rezervă pentru {{minuteRezervare}}.",
              when: (f) => f.cardProvider !== null,
            },
            {
              text: "Voucher cadou, ca metodă de plată; o comandă cu voucher nu se poate plăti ramburs.",
              when: (f) => f.vouchers !== null,
            },
          ],
        },
      ],
    },
    {
      title: "Livrarea",
      blocks: [
        {
          p: "Livrarea la adresă se face prin curier; metodele și costurile se afișează la finalizarea comenzii.",
        },
        { p: "Colaborăm pentru livrare cu {{curier}}.", when: (f) => f.carrier !== null },
        { p: "{{notaLivrare}}", when: (f) => f.deliveryNotice !== "" },
        {
          p: "Ridicare personală de la: {{adresaRidicare}}. Program de ridicare: {{programRidicare}}.",
          when: (f) => f.pickupEnabled,
        },
        {
          p: "[de completat: condițiile pentru produsele voluminoase sau paletizate, de confirmat cu avocatul]",
        },
      ],
    },
    {
      title: "Retragere și returnare",
      blocks: [
        {
          p: "Termenul de retragere este de {{zileRetragere}} de la primirea produselor. Condițiile sunt în {{pagina:returns}}.",
        },
        {
          p: "Te poți retrage din contract și online, fără cont: {{retragere}}. Legătura e pe fiecare pagină a magazinului; primești pe email confirmarea de primire, cu data și ora trimiterii.",
        },
      ],
    },
    {
      title: "Produse digitale",
      blocks: [
        {
          p: "Accesul la conținutul digital se acordă după confirmarea plății; la comenzile cu produse fizice și digitale plătite la livrare, după livrarea coletului.",
        },
        {
          p: "La cumpărare se cere o bifă separată prin care soliciți livrarea imediată și confirmi pierderea dreptului de retragere pentru conținutul digital, cu textul afișat la finalizarea comenzii.",
        },
      ],
    },
    {
      title: "Vouchere cadou",
      when: (f) => f.vouchers !== null,
      blocks: [
        { p: "Voucherele cadou sunt valabile {{zileVoucher}}; cele expirate își pierd valoarea." },
        {
          p: "Un voucher cumpărat și nefolosit deloc se poate rambursa în {{zileRetragereVoucher}}; unul folosit, chiar și parțial, nu se mai rambursează.",
        },
      ],
    },
    {
      title: "Puncte de loialitate",
      when: (f) => f.loyalty !== null,
      blocks: [
        {
          p: "Magazinul are un program de puncte de loialitate; punctele expiră după {{luniPuncte}}.",
        },
        { p: "[de completat: regulile programului de puncte, de confirmat cu avocatul]" },
      ],
    },
    {
      title: "Garanția",
      blocks: [
        {
          p: "Bunurile au garanție legală de conformitate de minimum doi ani de la livrare. Notificarea Uniunii Europene despre drepturile tale: {{garantie}}.",
        },
        {
          p: "Conținutul digital și serviciile digitale beneficiază și ele de garanția legală de conformitate.",
        },
        { p: "[de completat: garanția legală și garanția comercială, de confirmat cu avocatul]" },
      ],
    },
    {
      title: "Reclamații și litigii",
      blocks: [
        { p: "Reclamațiile se trimit la {{email}} sau telefonic, la {{telefon}}." },
        { p: "Informații despre soluționarea litigiilor: {{pagina:anpc}}." },
      ],
    },
    {
      title: "Datele personale",
      blocks: [{ p: "Vezi {{pagina:privacy}} și {{pagina:cookies}}." }],
    },
    {
      title: "Legea aplicabilă",
      blocks: [
        {
          p: "[de completat: legea aplicabilă și instanțele competente, de confirmat cu avocatul]",
        },
      ],
    },
  ],
};
