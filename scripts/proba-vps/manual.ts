/**
 * Pașii pe care îi face proprietarul cu mâna (scriși pentru un începător, pentru magazinul instalat pe server) și motivele
 * pentru pașii din liste care nu se aplică pe server. Fiecare pas din liste trimite la un card, la un motiv sau la o probă
 * automată (`lista-pasi.txt`).
 */
export interface ManualCard {
  title: string;
  /** Când se face: «acum» sau când există contul, cheia ori serverul respectiv. */
  when: "acum" | "cand-ai-contul" | "la-lansare";
  steps: string[];
}

export const CARDS: Record<string, ManualCard> = {
  "emailuri-comenzi": {
    title: "Emailurile de comandă ajung",
    when: "acum",
    steps: [
      "Deschide căsuța adresei de probă (și folderul «Spam»).",
      "Caută emailurile comenzilor făcute de probă (numerele sunt în raport): confirmare, plată confirmată, expediere, anulare.",
      "Fiecare să fie în română, cu sumele în «lei», cu produsele corecte și cu legătura «Retrageți-vă din contract aici».",
      "Apasă legătura din email: trebuie să se deschidă magazinul tău, nu alt site.",
    ],
  },
  "emailuri-cont": {
    title: "Contul de client: confirmare și parolă uitată",
    when: "acum",
    steps: [
      "Din emailul «Confirmă adresa», trimis de probă, apasă linkul și apoi butonul din pagină.",
      "Apasă linkul a doua oară: trebuie să spună că nu mai poate fi folosit.",
      "Autentifică-te în magazin cu contul de client și verifică «Contul meu»: comenzile, adresele, datele personale.",
      "La «Parolă uitată» cere linkul de două ori: primul link nu mai merge, al doilea merge.",
    ],
  },
  "emailuri-newsletter": {
    title: "Newsletter, coș abandonat și cereri de recenzie (emailuri de marketing)",
    when: "acum",
    steps: [
      "Dacă funcția «Newsletter» e pornită: confirmă abonarea din email, apoi apasă «Dezabonează-te» din emailul de bun venit.",
      "Dacă o pornești pentru probă, în «Promovare» → «Abonați» verifică starea adresei tale.",
      "Coșul abandonat și cererile de recenzie trimit emailuri după ore sau zile: pornește-le doar cu adresa ta de probă și verifică a doua zi.",
    ],
  },
  "emailuri-domeniu": {
    title: "Emailurile nu ajung în spam (SPF, DKIM, DMARC)",
    when: "acum",
    steps: [
      "«Setări» → «Email» (cont de proprietar): trimite un email de test către o adresă Gmail.",
      "În Gmail deschide mesajul → meniul cu trei puncte → «Afișează originalul»: SPF, DKIM și DMARC trebuie să fie «PASS».",
      "Trimite și un răspuns din Gmail către adresa magazinului și verifică că primești mesajul.",
    ],
  },
  "plati-card": {
    title: "Plata cu cardul (Netopia sau EuPlătesc)",
    when: "cand-ai-contul",
    steps: [
      "Proba automată nu configurează chei de plată. Fă acest card separat, după ce ai contul de test al procesatorului.",
      "«Setări» → «Plăți cu card» (proprietar): completează cheile de test (sandbox), salvează, testează conexiunea.",
      "Fă o comandă cu card de test: o dată reușită, o dată refuzată. Comanda refuzată nu trebuie să fie «plătită».",
      "Din «Bani» → «Plăți»: rambursează o parte, apoi tot.",
      "Nu treci în LIVE până nu ai verificat totul în sandbox.",
    ],
  },
  facturare: {
    title: "Facturarea cu Oblio (factură, proformă, storno, stoc)",
    when: "cand-ai-contul",
    steps: [
      "Proba automată nu configurează chei de facturare. Fă acest card separat, cu un cont Oblio de test.",
      "«Setări» → «Facturare» (proprietar): email, cheie API, CIF, serii; testează conexiunea.",
      "Comandă cu ramburs: apare factura. Comandă cu transfer: întâi proformă, iar factura după «Marchează plătit».",
      "Anulează o comandă facturată: apare stornarea. Rambursează parțial: storno doar pe suma respectivă.",
      "Verifică în Oblio totalul, TVA-ul și descărcarea de gestiune; verifică rotunjirea cu proforme.",
      "«Stoc» → «Stoc din Oblio»: citește gestiunile, bifează-le și sincronizează.",
    ],
  },
  curier: {
    title: "Curierul wootPRO (AWB, etichetă, urmărire)",
    when: "cand-ai-contul",
    steps: [
      "Proba automată nu configurează chei de curier. Fă acest card separat, cu contul wootPRO.",
      "«Setări» → «Curieri» (proprietar): completează datele, «Mod test», testează conexiunea, alege wootPRO.",
      "La finalizare, cu o adresă din București și una din alt județ, apar prețurile curierilor.",
      "Pe o comandă de probă: «Creează AWB», «Etichetă PDF», «Anulează AWB»; verifică în contul wootPRO.",
      "La primul AWB real verifică stările (predat, livrat, returnat), orele și costul asigurării.",
    ],
  },
  "comenzi-admin": {
    title: "Comenzi: ecranele pe care proba nu le parcurge",
    when: "acum",
    steps: [
      "«Comenzi» → «Tablă»: la o comandă plătită sau cu ramburs, apasă butonul de pe fișă; face același lucru ca din comandă.",
      "«Comenzi» → «Oferte de plată» → «Ofertă nouă»: deschide linkul într-o fereastră privată.",
      "Pe o comandă: marcajul «La furnizor…» se vede în listă, dar clientul nu îl vede.",
      "«Comenzi» → «Rambursuri»: «Marchează încasat» cu suma, referința și data (o dată cu altă sumă).",
      "Comandă cu «Ridicare personală»: «Marchează ridicată și încasată».",
      "Clopoțelul și contoarele din meniu apar la o comandă nouă.",
      "«Setări» → «Șabloane email»: previzualizează un șablon și trimite un email de test către adresa de probă.",
    ],
  },
  retururi: {
    title: "Retururi din contul de client",
    when: "acum",
    steps: [
      "Cu un cont de client confirmat, plasează o comandă; în administrare marcheaz-o livrată.",
      "Din «Contul meu» cere returul; în administrare: aprobare, recepție, inspecție, rambursare.",
      "Încearcă și cazurile refuzate: cantitate mai mare decât cea cumpărată, al doilea retur pentru aceeași bucată.",
      "În «Comenzi» → «Retururi» → «Motive»: filtrează și descarcă CSV-ul.",
    ],
  },
  "cont-client": {
    title: "Contul de client (după confirmarea emailului)",
    when: "acum",
    steps: [
      "Comenzile făcute înainte ca vizitator cu aceeași adresă apar în cont; factura și cronologia fără note interne.",
      "«Comandă din nou», adrese (adaugă, editează, implicită), «Favorite» dacă funcția e pornită.",
      "«Date personale»: schimbă numele și telefonul, descarcă datele tale, apoi șterge un cont de probă fără comenzi deschise.",
      "Un al doilea client nu poate deschide comanda sau factura primului (pagină de negăsit).",
      "Un client obișnuit care deschide «/admin» nu intră.",
    ],
  },
  catalog: {
    title: "Produse: variante, atribute, documente, fișe explodate",
    when: "acum",
    steps: [
      "La un produs: fila «Variante» (generează, editează, greutate), fila «Prețuri», fila «Conformitate» (clasă energetică și EPREL).",
      "Fila «Documente»: încarcă un PDF (se descarcă) și un fișier redenumit în .pdf sau un PDF cu formular (refuzat).",
      "«Produse» → «Categorii», «Branduri», «Atribute», «Colecții»: creează, mută, reordonează.",
      "Duplică un produs și arhivează copia. Coșul de gunoi și ștergerea definitivă: doar pe copia ta de probă.",
      "Fila «Media»: adaugă două imagini, schimbă ordinea, scoate una.",
      "Dacă ai pornit «Fișe explodate»: fișă nouă cu puncte, apoi adaugă o piesă în coș din tabel.",
    ],
  },
  "editare-rapida": {
    title: "Produse: editare din listă și în masă",
    when: "acum",
    steps: [
      "Creionul din listă: schimbă titlul, starea, stocul și prețul; un preț cu trei zecimale e refuzat.",
      "Bifează două produse de probă: ajustează prețul cu un procent, schimbă starea, categoria, brandul.",
      "Pe telefon: atinge un produs, schimbă prețul din panoul de jos; «Selectează», «⋯» → «Exportă…».",
      "Începe să schimbi titlul fără să salvezi și încearcă să pleci: apare «Modificări nesalvate».",
    ],
  },
  import: {
    title: "Importuri de produse, stoc și prețuri NIR",
    when: "acum",
    steps: [
      "«Produse» → «Import produse»: descarcă șablonul XLSX, încarcă-l neschimbat («Verifică»), apoi un fișier cu 3 produse noi.",
      "Cu linkuri de poze de pe domeniul permis la «Setări» → «Securitate»: pozele apar în ordine; cele greșite dau un motiv.",
      "Importul WooCommerce și importul de stoc: întâi doar «Verifică» (previzualizare), aplică numai dacă totul e corect.",
      "«Import prețuri NIR»: șablon, previzualizare, confirmă; rularea a doua nu schimbă nimic.",
      "«Istoric importuri»: raportul CSV se deschide în Excel pe coloane.",
    ],
  },
  excel: {
    title: "Fișierele CSV se deschid corect în Excel",
    when: "acum",
    steps: [
      "Proba a salvat fișierele descărcate în folderul raportului («descarcari»). Deschide fiecare cu dublu-clic.",
      "Coloanele sunt separate, iar diacriticele corecte («Adresă», «Preț», «Șurub», nu «AdresÄƒ»).",
      "Descarcă încă o listă la alegere (abonați, vouchere, retururi) și verifică la fel.",
    ],
  },
  stoc: {
    title: "Stoc: ajustări, tampon, praguri, depozite",
    when: "acum",
    steps: [
      "«Produse» → «Stoc»: pe un produs de probă «Tampon» 2; în magazin nu se mai poate cumpăra peste cantitatea rămasă.",
      "Pornește «Stoc mic», schimbă pragul unei variante și șterge-l.",
      "La un produs vândut la pas (metri, mp): o cantitate care nu e multiplu de pas e refuzată cu mesaj în română.",
      "La un produs epuizat: «Anunță-mă când revine» cere acordul; după ce pui stoc, vine emailul.",
      "Dacă folosești mai multe depozite: creează unul și transferă; apoi oprește funcția.",
      "Fă un inventar de probă: numără 20 de produse și compară cu aplicația.",
    ],
  },
  "preturi-grupuri": {
    title: "Grupuri de clienți, parteneri și prețuri de intrare",
    when: "acum",
    steps: [
      "«Clienți» → «Grupuri de clienți»: pune un client de probă în «Client fidel» și unul în «Partener 1».",
      "Clientul fidel vede «−5%»; partenerul vede «Avantaj partener»; vizitatorul vede prețul public.",
      "Pune un preț de achiziție la un produs; nicăieri în magazin nu apare acest preț.",
      "Comanda de partener și factura arată doar prețul plătit.",
      "Filtrul «fără preț NIR» și «Vânzări per grup».",
    ],
  },
  puncte: {
    title: "Puncte de loialitate (dacă le folosești)",
    when: "acum",
    steps: [
      "«Setări» → «Funcții»: pornește punctele; «Setări» → «Puncte»: tratamentul TVA, confirmat de contabil.",
      "Ca proprietar dă puncte unui client de probă; la finalizare folosește-le (rămâne de plată cel puțin 1 leu).",
      "Anulează comanda: punctele se întorc. Un partener nu primește puncte.",
      "«Clienți» → «Datorie în puncte»: descarcă CSV-ul.",
    ],
  },
  vouchere: {
    title: "Vouchere cadou (dacă le folosești)",
    when: "cand-ai-contul",
    steps: [
      "Cere întâi confirmarea contabilului pentru TVA, apoi «Setări» → «Vouchere cadou».",
      "Cumpără un voucher pentru adresa de probă, folosește-l parțial, apoi total.",
      "Un cod greșit e refuzat; anularea comenzii întoarce soldul.",
      "Pune produsul «Voucher cadou» pe «Ciornă»: nu se mai vinde, iar codurile emise merg.",
    ],
  },
  cupoane: {
    title: "Cupoane: limite și cazuri speciale",
    when: "acum",
    steps: [
      "Cupon cu o singură folosire și unul expirat: a doua folosire e refuzată.",
      "Cupon «Transport gratuit» și cupon «Doar la prima comandă».",
      "Cupon care nu se aplică grupurilor cu preț redus: încearcă din contul unui partener.",
      "«Generează coduri»: un lot de 5 și descărcarea lui.",
    ],
  },
  recenzii: {
    title: "Recenzii de produs (dacă funcția e pornită)",
    when: "acum",
    steps: [
      "Cu un client care a cumpărat, scrie o recenzie; aprob-o în «Clienți» → «Recenzii»: apare «Achiziție verificată».",
      "Scrie o recenzie cu textul <script>alert(1)</script>: apare ca text, nu se execută.",
      "Răspunde public; autorul o editează; dezactivează cererea de recenzie din email.",
    ],
  },
  digitale: {
    title: "Produse digitale (dacă vinzi)",
    when: "cand-ai-contul",
    steps: [
      "Creează un produs digital cu un fișier și cumpără-l cu transfer bancar; «Marchează plătit».",
      "Clientul primește accesul; linkul de descărcare expiră; alt cont nu îl poate deschide.",
      "Din «Comenzi» → «Acces digital»: resetează, prelungește, retrage.",
      "La un coș cu produs fizic și digital: transportul se calculează doar pentru cel fizic.",
    ],
  },
  checkout: {
    title: "Finalizare: cazurile pe care proba nu le acoperă",
    when: "acum",
    steps: [
      "Produs «La comandă» în coș: rambursul e dezactivat, cu explicație.",
      "Coș peste limita de ramburs (10.000 lei persoană fizică, 5.000 lei firmă): rambursul dispare.",
      "Produs paletizat sau supradimensionat: doar transport paletizat, fără easybox.",
      "Prag de transport gratuit («Setări» → «Coș și transport»): sub prag plătești, peste prag e gratuit.",
      "«Județ»: scrie «timis» fără diacritice și alege «Timiș», apoi primele litere la «Localitate».",
    ],
  },
  "setari-livrare": {
    title: "Zone și costuri de livrare",
    when: "acum",
    steps: [
      "«Setări» → «Zone de livrare»: schimbă un preț; o zonă cu un județ deja luat e refuzată.",
      "Fără curier legat, orice județ fără tarif nu primește livrare, iar «Acasă» avertizează: completează toate județele înainte de comenzi.",
      "Sub «Taxă de ramburs» apare nota că nu poate depăși costul tău.",
      "Pune înapoi valorile tale.",
    ],
  },
  "setari-magazin": {
    title: "Datele firmei, funcții opționale și mentenanță",
    when: "acum",
    steps: [
      "«Setări» → «Firmă»: date reale; email greșit («abc») e refuzat cu mesaj.",
      "Dacă firma nu e plătitoare de TVA: debifează, verifică să nu apară TVA în magazin și în email, apoi pune la loc.",
      "«Setări» → «Funcții»: pornește și oprește pe rând ce folosești; oprite, nu mai apar în magazin.",
      "«Setări» → «Mentenanță»: pornește, verifică într-o fereastră privată, oprește.",
      "Un angajat fără drept nu vede «Funcții».",
    ],
  },
  aspect: {
    title: "Aspect, temă și logo",
    when: "acum",
    steps: [
      "«Magazinul meu» → «Aspect și temă»: alege o temă, pune logo-ul, salvează; apoi revino la ce folosești.",
      "O culoare cu contrast prea mic e refuzată.",
      "Culorile administrării urmează culorile magazinului.",
      "Cu tema «Piatră și apă»: subsolul are legăturile legale; pe telefon nu se derulează lateral; butonul de pauză oprește mișcarea.",
    ],
  },
  editor: {
    title: "Editor pe site: pagina de start, meniuri, texte",
    when: "acum",
    steps: [
      "«Magazinul meu» → «Editor pe site»: schimbă un titlu, «Aplică» (vizitatorul vede încă textul vechi), apoi «Publică».",
      "Secțiune nouă cu fotografie; mută și ascunde o secțiune; «Variante vechi» aduce varianta dinainte.",
      "Două ferestre pe aceeași pagină: a doua spune că pagina a fost schimbată.",
      "«Meniuri»: o intrare nouă în subsol. «Toate textele»: schimbă un text, publică, verifică în magazin.",
      "Pagina de start a magazinului deja instalat păstrează textul vechi de garanție: schimbă-l aici.",
    ],
  },
  continut: {
    title: "Pagini, blog, bannere, întrebări frecvente, lucrări",
    when: "acum",
    steps: [
      "Un banner nou și un articol de blog (dacă «Blog» e pornit); dezactivează-le după.",
      "Blocuri salvate și blocul «Produse» cu produse alese manual.",
      "Previzualizarea unei ciorne: adresa nu se deschide într-o fereastră privată.",
      "Dacă «Lucrări» e pornit: o lucrare cu fotografie, un tip, filtrul pe /lucrari, o lucrare ciornă nu se vede.",
      "Încearcă să ștergi o fotografie folosită: «Fișierul este folosit».",
    ],
  },
  "pagini-legale": {
    title: "Paginile legale (cu avocatul)",
    when: "la-lansare",
    steps: [
      "Publicarea cere contul de proprietar și textul revizuit de avocat.",
      "«Magazinul meu» → «Pagini legale»: «Termeni și condiții», «Confidențialitate», «Retur», «Cookie-uri», «ANPC și SAL».",
      "O ciornă cu «[de completat: …]» nu se poate publica.",
      "După publicare, o comandă de probă salvează versiunea acceptată.",
    ],
  },
  "cerinte-legale": {
    title: "Retragere, garanție și texte legale în magazin",
    when: "acum",
    steps: [
      "În emailul de confirmare al comenzii există «Retrageți-vă din contract aici».",
      "«Setări» → «Firmă»: nu există câmpul SOL/ODR; adresele ANPC și SAL sunt corecte.",
      "Cu avocatul: verifică textele formularului de retragere și ale garanției.",
    ],
  },
  media: {
    title: "Imagini și fișiere",
    when: "acum",
    steps: [
      "Trage trei imagini în «Imagini și fișiere»: apar barele de progres și miniaturile.",
      "Un fișier nepermis sau peste 20 MB e refuzat cu mesaj.",
      "Text alternativ și taguri; un folder; mută o imagine; regenerează variantele.",
      "Pune o imagine ca logo de brand; ștergerea ei e refuzată cât e folosită.",
      "Dacă ai pornit imaginile din descrieri la import, verifică un produs importat.",
    ],
  },
  roluri: {
    title: "Colegi, roluri și drepturi (cont de proprietar)",
    when: "acum",
    steps: [
      "«Setări» → «Utilizatori»: invită câte un coleg de probă (Manager, Editor, Depozit, Contabil, Suport), pe adrese ale tale.",
      "Fiecare vede doar meniul lui; adresele interzise spun «Acces interzis»; sumele și datele personale nu apar unde nu au voie.",
      "Invitația folosită a doua oară e refuzată; «Retrimite» invalidează linkul vechi.",
      "Retrage accesul unui coleg cât e conectat: la următoarea pagină e scos.",
      "«Setări» → «Roluri»: un rol nou și atribuirea lui.",
    ],
  },
  securitate: {
    title: "Securitate: 2FA, sesiuni, blocare, jurnal",
    when: "acum",
    steps: [
      "Contul tău → «Securitatea contului»: activează verificarea în doi pași, cu codurile de rezervă salvate.",
      "Conectează-te cu codul, apoi cu un cod de rezervă (al doilea oară același cod e refuzat).",
      "Greșește parola unui cont de client de probă până apare «Prea multe încercări»; deblochează-l din instrucțiuni.",
      "«Setări» → «Securitate» (proprietar): «Adresa vizitatorului» corectă pentru Cloudflare, fără avertisment.",
      "«Jurnal de audit»: apar conectările și acțiunile tale; sumele de cost apar ascunse.",
    ],
  },
  rapoarte: {
    title: "Panou și rapoarte (cifrele)",
    when: "acum",
    steps: [
      "«Acasă»: apasă cifrele din «De rezolvat acum»; lista deschisă are aceeași cifră.",
      "Rapoarte: perioade diferite; «Vânzări» și «Încasat» diferă cum trebuie; «Stoc», «Retururi», «Clienți».",
      "Un cont de Manager nu vede sume; proprietarul le vede.",
      "«Rapoarte programate»: pornește unul spre adresa de probă.",
      "«TVA de raportat» se compară cu facturile, cu contabilul.",
    ],
  },
  marketing: {
    title: "Google: Analytics, Merchant și SEO",
    when: "la-lansare",
    steps: [
      "«Promovare» → «Analytics»: un ID greșit e refuzat; cu ID-ul real, nimic nu pornește înainte de «Acceptă».",
      "«Feed Merchant»: setări, categorii, produse fără cod de bare; încarcă feed-ul în Merchant Center.",
      "«Audit SEO»: un produs fără descriere SEO apare în listă.",
      "Search Console: adaugă site-ul și trimite sitemap-ul.",
    ],
  },
  vizual: {
    title: "Telefon real, tema închisă și tastatura",
    when: "acum",
    steps: [
      "Pe un iPhone (Safari) și un Android (Chrome) reale: magazin, coș, finalizare, administrare.",
      "Atinge câmpuri în administrare: pagina nu se mărește.",
      "Treci în tema «Întunecat» prin ecranele principale; totul se citește.",
      "Doar cu tastatura (Tab, Enter) adaugă în coș și mergi până la finalizare; focusul se vede.",
    ],
  },
  instalare: {
    title: "Instalarea și asistentul (la următoarea instalare)",
    when: "la-lansare",
    steps: [
      "Asistentul cere codul de instalare; se poate relua; după final nu mai există.",
      "La pasul cu parola, adresa paginii nu conține parola.",
      "«Datele demo» se pot șterge din «Setări» → «Date demo», doar dacă le-ai adăugat tu.",
      "Copiază APP_KEY și codul de instalare în managerul de parole.",
    ],
  },
  server: {
    title: "Serverul: copii, restaurare, repornire, monitorizare",
    when: "acum",
    steps: [
      "Descarcă o copie pe calculator (pc\\descarca-copia.cmd) și păstrează cheia separat.",
      "«Acasă»: cardul copiei zilnice spune «La zi»; pe server rămân cel mult 3 copii.",
      "Repornește serverul: magazinul revine singur.",
      "Monitorizare din afară pe https://domeniul-tău/api/health.",
      "Google Drive (dacă îl folosești): copie de noapte și restaurare pe un server nou.",
      "Restaurarea după probă: o faci tu, cu pașii din instrucțiuni.",
    ],
  },
  actualizare: {
    title: "Actualizarea la o versiune nouă",
    when: "la-lansare",
    steps: [
      "Fă o copie, apoi urmează capitolul «Actualizarea magazinului».",
      "«Setări» → «Actualizări» (proprietar): versiunea nouă, istoricul în ora României, fără avertisment de integritate.",
      "Produsele și comenzile de dinainte sunt la locul lor.",
    ],
  },
};

export const REASONS: Record<string, string> = {
  dezvoltare:
    "Se verifică doar pe calculatorul de dezvoltare (comenzi npm, teste, depozit Git, fișiere din proiect), nu pe magazinul instalat.",
  stiva:
    "Privește stiva de probă din Docker de pe calculatorul de dezvoltare, nu serverul instalat.",
  github: "Privește verificările din GitHub (CI), nu magazinul instalat.",
  demo: "Folosește furnizorul DEMO, care nu există pe un server instalat; funcția se probează cu furnizorul real (vezi cardurile).",
  informare:
    "Este o informare sau o citire de document; nu are un rezultat de verificat în magazin.",
  neconstruit: "Lista însăși spune că funcția nu e construită sau că pasul nu se verifică de mână.",
  inlocuit: "Pasul a fost înlocuit de o decizie ulterioară (de exemplu alt furnizor integrat).",
  proba: "Este pornirea probei însăși sau citirea raportului ei.",
};
