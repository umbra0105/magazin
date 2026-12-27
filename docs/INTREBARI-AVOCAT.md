# Întrebări pentru avocat — termene de livrare, prețul redus, date personale, stoc

**Stare:** de trimis · **Întocmit:** 2026-10-21 · **Pentru:** avocatul care revizuiește textele legale ale magazinului

Magazin online din România (B2C, persoane fizice și firme), echipamente și materiale pentru piscine, plată prin card, ramburs și transfer
bancar, plus produse digitale (tutoriale video). Vânzare doar în România. Întrebările vin din ce construim acum și din ce urmează.
Unde apare **(adăugată de Claude)**, întrebarea nu era în planul inițial: a apărut din analiza de față și trebuie confirmată că e relevantă.

## Ce știm deja de la proprietar (nu mai trebuie întrebat)

- Se vând produse în **ml, mp, kg, litri și bucăți**, cu **pas de vânzare**: se comandă doar multipli ai ambalajului (rolă de liner de 41,25 mp,
  cutie de mozaic de 2,03 mp, sac de bisulfat de 25 kg, țeavă în multipli de 2,5 ml, lemn în bucăți de 1,5 / 1,8 / 2,1 / 2,6 ml). **Nu se taie
  la cerere** în magazinul online.
- Se vând și produse **comandate la furnizor după comandă** („la comandă”), cu termen de livrare afișat; în comenzi mixte, livrarea se face
  **toată odată**.
- Facturile se emit prin Oblio; magazinul fizic, cel online și depozitul sunt în aceeași locație.

**Cum răspunzi:** scrie sub fiecare întrebare, în „Răspuns”. „Nu e nevoie” sau „depinde de …” sunt răspunsuri bune.

---

## 1. Termenul de livrare pentru produsele „la comandă” și pentru comenzile cu mai multe produse

Unele produse sunt în stoc, altele „la comandă” (le aducem de la furnizor într-un număr de zile afișat pe pagina produsului, de exemplu
14 zile). Clientul le poate comanda și plăti înainte să existe în stoc. Dacă într-o comandă sunt și produse din stoc, și produse „la comandă”,
livrăm **toată comanda odată**, la termenul produsului cel mai lent.

**1.1.** Termenul general de livrare este de cel mult **30 de zile** de la comandă, dacă nu s-a convenit altfel. Este suficient să afișăm
termenul estimat (de exemplu „livrare în 14 zile”) pe pagina produsului, în coș, la plată și în emailul de confirmare? Ce formulare
ne recomandați (termen „estimat” sau „maxim”)?

Răspuns:

**1.2.** Dacă un produs „la comandă” are un termen mai mare de 30 de zile (de exemplu 45 de zile), ce trebuie să facem ca să fie valid
(acord expres al clientului, bifă separată, mențiune în emailul de confirmare)?

Răspuns:

**1.3.** Dacă **furnizorul nu mai poate livra** produsul după ce clientul a plătit, ce procedură de informare și rambursare trebuie să
urmăm (termen de returnare a banilor, cine suportă costurile, ce se scrie în termeni)? Putem anula doar partea nelivrabilă dintr-o comandă
cu mai multe produse?

Răspuns:

**1.4.** Poate clientul **anula** comanda cu produse „la comandă” înainte de expediere, cu rambursare integrală, fără să invocăm dreptul de
retragere de 14 zile? Ce spunem în termeni?

Răspuns:

**1.5. Ramburs la produse „la comandă”.** Dacă produsul a fost adus special și clientul refuză colețul la livrare, există restricții legale
sau recomandări (de exemplu cerem plata în avans pentru aceste produse)? *(Decizia de produs se ia la construirea comenzilor.)*

Răspuns:

**1.6. Ce afirmăm (și ce NU) despre returnarea produselor „la comandă” (adăugată în Faza 9).** Magazinul NU scrie pe site «nu se pot returna» pentru produsele aduse de la furnizor și nu blochează nimic pe această bază. Excepția de la dreptul de retragere de 14 zile este pentru bunuri **făcute după specificațiile clientului** (sau personalizate), nu automat pentru cele pe care le comandăm noi de la furnizor pentru că nu sunt în stoc. Confirmați că un produs standard, doar adus la comandă, rămâne returnabil în 14 zile? Ce textul recomandați (la produs, la plată, în termeni)? *(Returnările se construiesc în Faza 14.)*

Răspuns:

---

## 2. Prețul redus și „cel mai mic preț din ultimele 30 de zile” (Omnibus)

Când afișăm un preț redus, legea cere să arătăm **cel mai mic preț practicat în ultimele 30 de zile** înainte de reducere. Magazinul își
păstrează istoricul prețurilor, dar produsele migrate din magazinul vechi (WooCommerce) **nu au istoric** de 30 de zile.

**Ce face aplicația acum (mini-faza `reparatii`, 2026-12-24), de confirmat:** reducerile sunt oprite implicit. Cu ele pornite, lângă
prețul redus (pagina produsului și cardurile) scrie «Cel mai mic preț din ultimele 30 de zile: …», calculat din cele 30 de zile
dinaintea aplicării prețului curent. La o reducere adâncită, referința e prețul redus dinainte. Fără niciun preț cunoscut dinaintea
reducerii, rândul lipsește (reducerea rămâne afișată). Cât timp reducerile sunt oprite, istoricul notează totuși prețul promoțional
programat: referința poate ieși mai mică decât ce a plătit cineva, niciodată mai mare.

**2.1.** Ce trebuie afișat exact: doar prețul de referință („cel mai mic preț din ultimele 30 de zile”), sau și procentul reducerii?
Cum trebuie formulat și unde pe pagină?

Răspuns:

**2.2.** Pentru ce tipuri de reduceri se aplică: promoții cu preț redus pe produs, reduceri programate (cu dată de început și de sfârșit),
cupoane de reducere, reducerea pentru client fidel/VIP (5% / 7%) și prețul pentru parteneri?

Răspuns:

**2.3.** Pentru **produsele migrate din magazinul vechi**, de la ce dată curge perioada de 30 de zile? Putem lansa reduceri imediat cu
prețul de la migrare ca referință, sau trebuie să așteptăm 30 de zile de la lansare sau să folosim prețurile din istoricul vechi (pe care
le avem doar parțial)?

Răspuns:

**2.4.** Dacă prețul unui produs scade de mai multe ori într-o lună, care e prețul de referință? Dacă produsul nu a fost vândut deloc
30 de zile, ce afișăm?

Răspuns:

*Notă pentru dezvoltare: fără răspunsul la această secțiune, afișarea reducerilor în magazin nu se lansează.*

---

## 3. Date personale (GDPR)

**3.1. Jurnalul de audit.** Aplicația ține un jurnal de acțiuni din administrare (cine a modificat ce, când). Jurnalul conține **adresa de
email** a persoanei care a făcut acțiunea și **nu poate fi șters** (protecție tehnică împotriva falsificării). (a) Pe ce temei legal îl
păstrăm? (b) Cât timp? (c) Ce răspundem la o cerere de ștergere a datelor din partea unui fost angajat/colaborator? (d) Se poate rezolva
prin anonimizarea adresei după un termen? (e) Ce scriem în politica de confidențialitate?

Răspuns:

**3.2. „Anunță-mă când revine în stoc”.** Pe pagina unui produs epuizat, clientul își poate lăsa adresa de email și primește **un singur
email** când produsul revine; apoi adresa se șterge din sistem (sau după 90 de zile, dacă produsul nu revine). (a) E suficient acest
mecanism? (b) Ce text de consimțământ/informare afișăm lângă câmp? (c) Termenul de 90 de zile e ales de noi: e acceptabil? (d) Emailul
de notificare e comunicare de serviciu sau de marketing (cere consimțământ separat)?

Răspuns:

**3.3. Adresele de livrare și datele comenzilor** sunt păstrate pentru obligații fiscale și contabile. Ce termene de păstrare și ce
proceduri de anonimizare la ștergerea contului ne recomandați? *(Se tratează la construirea contului de client; întrebarea e pusă acum
ca să fie pregătit răspunsul.)*

Răspuns:

**3.4. Cookie-ul coșului de oaspete (adăugată în Faza 8).** Coșul unui vizitator neautentificat se păstrează cu un cookie propriu
(valoare aleatorie, `httpOnly`, `SameSite=Lax`, `Secure` în producție, valabilitate setabilă din admin; în baza de date stă doar
amprenta lui, nu valoarea). Îl tratăm ca **strict necesar** (fără el coșul nu funcționează): nu cere consimțământ și apare în
categoria «necesar» din consimțământ, nu ca alegere. **Cookie-ul coșului de oaspete e tehnic necesar: de confirmat formularea din
politica de cookie-uri** (durata, scopul, dacă trebuie menționat separat de cookie-ul de consimțământ).

Răspuns:

**3.5. Jurnalul de accesări la produsele digitale (adăugată în Faza 14b).** Pentru fiecare vizionare sau descărcare a unui produs digital păstrăm momentul, modulul, adresa IP și user-agent-ul, ca să putem opri abuzul (același cont folosit de multe adrese). IP-ul și user-agent-ul se păstrează un număr de zile setabil (implicit 180) și apoi devin nule; la ștergerea contului devin nule imediat. Care e termenul acceptabil, pe ce temei legal ne bazăm (interes legitim?) și ce scriem în politica de confidențialitate?

Răspuns:

---

## 4. Vânzarea la metru, pe suprafață și în ambalaje (adăugată de Claude)

Vindem și produse la **metru liniar, metru pătrat sau kilogram**, în cantități care sunt multipli ai unui ambalaj (rolă de liner de
41,25 mp, cutie de mozaic de 2,03 mp, țeavă în multipli de 2,5 ml). Online se vinde doar ambalajul sau multiplii lui (pas de vânzare); nu se taie la cerere.

**4.1.** Dreptul de retragere de 14 zile se aplică normal acestor produse (rolă întreagă, cutie întreagă, sac sigilat)? Ce se întâmplă cu
un produs deschis sau tăiat de client?

Răspuns:

**4.2.** Dacă în viitor vindem și **produse tăiate/confecționate la cerere** (de exemplu liner sau țeavă la dimensiune), se aplică excepția
de la dreptul de retragere pentru produse realizate conform specificațiilor clientului? Ce mențiune trebuie afișată înainte de comandă?

Răspuns:

*Legătură (Faza 9): vezi și 1.6. Nu afirmăm pe site că produsele „la comandă” nu se returnează; excepția se aplică doar produselor realizate după specificațiile clientului.*

**4.3.** Pentru produsele chimice (de exemplu bisulfat de sodiu) există obligații de informare, de limitare a livrării sau de
etichetare pe care trebuie să le reflectăm în magazin (fișă de securitate, avertismente, restricții de vânzare la distanță)?

Răspuns:

---

## 5. Texte legale și licențe (se vor folosi înaintea lansării)

**5.1. Textele legale generate** (termeni și condiții, politica de confidențialitate, politica de cookie-uri, politica de retur,
informații precontractuale). Instalatorul generează șabloane precompletate cu datele firmei. Putem trimite șabloanele spre revizuire
când sunt gata?

Răspuns:

**5.2. Bifa de renunțare la dreptul de retragere pentru conținut digital** (tutoriale video livrate imediat): este separată de acceptarea
termenilor, nepre-bifată, obligatorie, salvată pe comandă. Textul propus este: „Solicit livrarea imediată a conținutului digital și confirm
că îmi pierd dreptul de retragere de 14 zile după începerea livrării.” Este suficient?

Răspuns:

**5.3. Licențele componentelor software.** Produsul se distribuie către clienți (instalare în magazinul lor). Fișierul
`THIRD-PARTY-NOTICES.md` listează dependențele; câteva au licențe cu cerințe speciale (LGPL pentru biblioteca de procesare a imaginilor,
CC-BY-4.0 pentru o bază de date de compatibilitate, FSL-1.1-Apache-2.0 pentru o unealtă de build). Putem trimite fișierul spre
verificare înainte de prima vânzare?

Răspuns:

---

## 6. Formularul «Anunță-mă când revine» (adăugată în Faza 7)

Formularul public cere o adresă de email și trimite UN singur mesaj când produsul revine în stoc; adresa se șterge după trimitere (sau după
perioada de păstrare din setări, 90 de zile implicit). Textele de acum sunt PROVIZORII (decizia utilizatorului, 2026-11-16):
bifa «Sunt de acord să primesc un singur email când produsul revine în stoc.» (obligatorie, nebifată) și, sub formular, «Adresa ta de email
este folosită doar pentru această notificare și se șterge după trimitere.»

**6.1.** Care este formularea finală a consimțământului și a informării (temei legal, scop, durata păstrării, drepturile persoanei, operatorul)?
Este suficientă o bifă plus o frază și un link către politica de confidențialitate, sau trebuie o informare mai lungă?

Răspuns:

**6.2.** Este corect să ștergem adresa imediat după trimitere, fără să păstrăm dovada consimțământului? Dacă trebuie păstrată dovada (data și
textul acceptat), cât timp și unde?

Răspuns:

---

## 7. Plasarea comenzii (adăugată în Faza 9)

**7.1. Textul butonului final.** Azi butonul este «Plasează comanda». Legea cere ca butonul de finalizare să indice clar obligația de plată (de exemplu «Comandă cu obligație de plată»)? Ce formulare recomandați pentru comenzile cu ramburs și pentru cele cu transfer bancar (unde plata se face după plasare)? Textul stă într-un singur mesaj, ușor de schimbat.

Răspuns:

**7.2. Adresa IP și user-agent pe comandă.** În Faza 9 NU salvăm adresa IP și user-agent-ul clientului pe comandă. Sunt necesare ca dovadă a consimțământului la Termeni sau la bifa legală? Dacă da, cât timp se păstrează și ce scriem în politica de confidențialitate?

Răspuns:

**7.3. Formularea consimțământului pentru Termeni.** Bifa obligatorie, nepre-bifată: «Am citit și sunt de acord cu Termenii și condițiile» (cu legături către pagini). Salvăm pe comandă textul exact, versiunea și momentul. Este suficient? Ce alte acorduri trebuie bifate separat la comandă (politica de confidențialitate, informații precontractuale)? *(Paginile legale reale vin în Faza 16; până atunci legăturile duc la pagini provizorii, noindex, marcate «în curs de redactare».)*

Răspuns:

---

## 8. Plățile online cu card (adăugată în Faza 10)

**8.1. Mesajul către client la rambursarea automată.** Când o plată cu cardul ajunge după expirarea rezervării și produsele nu mai sunt
în stoc, comanda se anulează, iar plata se rambursează automat. Pe pagina comenzii și în urmărire scriem acum: «Plata a ajuns după
expirarea rezervării, iar produsele nu mai sunt în stoc. Comanda a fost anulată, iar suma plătită va fi returnată.» (cu Netopia, unde
rambursarea poate cere o acțiune manuală, nu scriem niciodată «rambursat» până nu e confirmat). Formularea e corectă juridic? Trebuie
menționat un termen în care banii ajung înapoi la client (depinde de bancă) și un contact?

Răspuns:

**8.2. Ce păstrăm de la procesator și cât timp.** Păstrăm pe plată: referința procesatorului, suma și moneda confirmate, ultimele 4 cifre
ale cardului (doar dacă le trimite procesatorul) și starea; NU păstrăm niciodată numărul cardului, CVV sau alte date de card. Evenimentele
primite (notificările) păstrează doar câmpurile verificate, nu corpul complet; cele respinse păstrează doar motivul și un hash al corpului.
Este în regulă ultimele 4 cifre ca dată personală? Cât timp păstrăm plățile, evenimentele și notificările respinse (acum fără ștergere
automată; propunere: plățile cât timp comenzile, 10 ani fiscal; evenimentele și respingerile 12 luni)?

Răspuns:

**8.3. Procesatorii în politica de confidențialitate.** Netopia și EuPlătesc devin împuterniciți/operatori asociați pentru plățile cu
card. Ce trebuie scris în politica de confidențialitate (identitate, scop, temei, destinatari, transfer în afara UE dacă e cazul) și avem
nevoie de contracte separate de prelucrare cu fiecare?

Răspuns:

**8.4. Textul legal al reîncercării plății.** Când o plată cu cardul eșuează, comanda rămâne în așteptare 24 de ore (setabil) și clientul
poate reîncerca plata dintr-un link; stocul se rezervă din nou doar dacă mai există. După 24 de ore comanda se anulează automat. Trebuie
să spunem clientului, înainte de plată, termenul de 24 de ore și faptul că produsele nu sunt rezervate între încercări? Unde (checkout,
pagina de eșec, email)?

Răspuns:

---

## 9. Emailurile comenzilor (adăugată în Faza 11)

Emailul de confirmare conține acum informațiile precontractuale (identitatea comerciantului din setări, produsele, prețul total cu TVA și
costul livrării, plata, livrarea și termenul, dreptul de retragere, formularul-model, garanția, reclamațiile și linkurile ANPC / SAL, dacă
sunt setate). Formulările de mai jos sunt PRUDENTE și provizorii; nu citează niciun temei legal. Textele stau în `packages/emails/src/catalog.ts`.

**9.1. Dreptul de retragere și produsele «La comandă».** În email scriem: «Ai dreptul să te retragi din contract, fără să dai vreun motiv, în
14 zile de la primirea produselor» și, la comenzile cu produse «La comandă», că acestea sunt o excepție, cu «condițiile comunicate înainte de
comandă». Atenție la legătura cu 1.6: nu afirmăm că produsele doar aduse de la furnizor nu se pot returna. Care e formularea corectă a excepției
(doar produsele făcute după specificațiile clientului), și ce trebuie să spunem despre produsele aduse doar la comandă?

Răspuns:

**9.2. Formularul-model de retragere în email.** Includem, ca text, modelul de formular (către comerciant, produsele, datele comenzii, numele și
adresa consumatorului, semnătura și data). E suficient în corpul emailului sau trebuie atașat ca document / link către o pagină?

Răspuns:

**9.3. Garanția legală.** Scriem doar că produsele beneficiază de garanția legală de conformitate, «a cărei durată și condiții sunt cele prevăzute de
lege», fără durată. Trebuie menționată durata (și, la produsele cu garanție comercială suplimentară, diferența)?

Răspuns:

**9.4. Reclamații, ANPC și SAL.** Punem datele de contact ale magazinului pentru reclamații și linkurile ANPC și SAL (platforma SOL s-a închis la 20 iulie 2025 și nu mai apare).
Sunt suficiente aceste informații în email, sau trebuie și un text explicit despre procedura de reclamație și termenele de răspuns?

Răspuns:

**9.5. Anularea unei comenzi plătite și rambursarea.** Când admin-ul anulează o comandă plătită, comanda NU se rambursează automat: emailul spune
«te anunțăm printr-un email separat când rambursarea este confirmată» și nu promite o sumă sau un termen; emailul de rambursare spune «banii ajung în
contul tău în funcție de banca ta». Sunt formulările corecte? Trebuie un termen maxim de returnare a banilor (de exemplu 14 zile)?

Răspuns:

**9.6. Păstrarea emailurilor trimise.** Păstrăm pe comandă doar starea trimiterii (șablon, destinatar, moment, stare), nu corpul emailului. Cât timp
păstrăm aceste rânduri (conțin adresa clientului)? Este suficient să dovedim trimiterea cu starea și momentul, sau trebuie păstrat și textul trimis?

Răspuns:

## 10. Oferta de plată cu link (adăugată în Faza 11)

**10.1. Consimțământul la plata din link.** Clientul primește un link personal către o ofertă pregătită de magazin; pe pagină vede produsele, livrarea și totalul, bifează acordul (aceeași formulare provizorie ca la checkout: «Am citit și sunt de acord cu Termenii și condițiile și cu Politica de confidențialitate») și plătește cu cardul. Comanda se creează abia la plată, iar acordul, textul lui și versiunea se salvează pe comandă. Este suficientă această bifă pentru un contract încheiat la distanță, fiindcă oferta a fost pregătită la cererea clientului? Trebuie arătate pe pagina ofertei informațiile precontractuale complete (identitatea comerciantului, dreptul de retragere, termenul de livrare) înainte de bifă? Unele produse din piscine sunt făcute la comandă: se aplică excepția de la dreptul de retragere?

Răspuns:

**10.2. Valabilitatea ofertei și prețul.** Oferta e valabilă implicit 72 de ore; dacă prețul, transportul, TVA-ul sau stocul se schimbă înainte de plată, oferta devine «învechită» și nu se mai poate plăti (magazinul creează una nouă). Este corect ca magazinul să nu fie obligat la prețul din ofertă după schimbare? Ce mențiune trebuie să apară pe pagina ofertei și în email despre această regulă?

Răspuns:

**10.3. Linkul personal.** Linkul conține un jeton secret și este valabil până la expirare; oricine îl deține poate plăti oferta, dar nu o poate modifica. Emailul cu link se păstrează o singură dată (nu se păstrează jetonul, doar amprenta lui). Este nevoie de o mențiune de confidențialitate suplimentară?

Răspuns:

## 11. Retururile din contul clientului (adăugată în Faza 14)

**11.1. Transportul returului și transportul inițial, pentru produse paletizate.** Cine suportă transportul returului (clientul, magazinul sau în funcție de motiv) și ce se rambursează din transportul plătit la comandă când clientul se retrage, mai ales la produsele paletizate (transport de 350 lei, ridicare cu mijloace speciale). În aplicație, rambursarea unui retur acoperă DOAR produsele returnate; transportul se poate adăuga manual de admin, cu motiv, până la transportul plătit. Nu se blochează nimic pe baza «la comandă», «paletizat» sau «supradimensionat» (vezi 1.6).

Răspuns:

**11.2. Momentul de la care curge fereastra de retur, la livrările pe palet și la ridicarea personală.** Fereastra (implicit 14 zile, setare) curge de la livrarea consemnată: la curier, momentul «livrat» al expedierii; la ridicare personală, momentul în care adminul marchează comanda «ridicată». La livrările pe palet, unde nu există curier cu confirmare automată, adminul consemnează manual livrarea. De confirmat dacă acesta e momentul corect (livrarea efectivă) și dacă fereastra se prelungește când clientul nu a putut verifica produsul la livrare.

Răspuns:

## 12. Produse digitale în comenzi mixte cu ramburs (adăugată în Faza 14b)

**12.1. Textul bifei de renunțare la dreptul de retragere pentru comenzi mixte cu plata la livrare.** La comenzile cu produse fizice și digitale plătite la livrare, accesul digital se activează abia după livrarea confirmată a coletului (nu la plasare și nu la plata către curier). Bifa separată («Solicit livrarea imediată a conținutului digital și confirm că îmi pierd dreptul de retragere de 14 zile după începerea livrării.») rămâne corectă când livrarea conținutului începe mai târziu, la livrarea coletului? Ce text recomandați pentru acest caz, și cum explicăm clientului, înainte de comandă, momentul începerii livrării? Produsele fizice din aceeași comandă își păstrează returul de 14 zile.

Răspuns:

## 13. Punctele de loialitate în exportul datelor contului (adăugată în mini-faza `ridicare-incasare`)

**13.1. Dreptul de acces și motivul ajustărilor manuale.** Din cont, clientul își descarcă datele («Descarcă datele»). Exportul cuprinde acum punctele de loialitate: soldul, punctele în așteptare cu data, istoricul de mișcări (tip, puncte, data, numărul comenzii, soldul după) și loturile cu data de expirare. Când magazinul ajustează manual soldul, adminul scrie un motiv, tratat ca notă internă: nu apare în pagina din cont și nu intră în export. Dreptul de acces cuprinde și motivul ajustărilor manuale? Dacă da, trebuie arătat integral sau într-o formă reformulată pentru client?

Răspuns:

**13.2. Programul de puncte oprit.** Dacă magazinul oprește programul de puncte, exportul nu mai conține secțiunea de puncte, deși istoricul rămâne păstrat în baza de date. Dreptul de acces cere ca istoricul păstrat să fie inclus și în acest caz?

Răspuns:

## 14. Voucherul cadou cumpărat pe site (adăugată în Faza 15c)

**14.1. Bifa legală la cumpărarea unui voucher cadou.** Magazinul vinde vouchere cadou (200 / 500 / 1.000 lei, valabile 365 de zile), trimise imediat pe email destinatarului. Un voucher cumpărat și nefolosit deloc se poate rambursa integral în 14 zile; unul folosit, chiar parțial, nu se mai rambursează. La cumpărare apare o bifă separată de Termeni, nepre-bifată, obligatorie, salvată pe comandă. Textul pentru conținut digital («…îmi pierd dreptul de retragere de 14 zile după începerea livrării») ar contrazice rambursarea voucherului nefolosit, așa că voucherul are text propriu, PROVIZORIU și editabil: «Solicit trimiterea imediată a voucherului cadou și am luat la cunoștință că pot cere rambursarea în 14 zile doar cât timp voucherul nu a fost folosit deloc.» Este corect? Ce formulare recomandați, și ce informații precontractuale trebuie arătate înainte de cumpărare (valabilitatea de 365 de zile, pierderea valorii la expirare, cine poate folosi codul)?

Răspuns:

## 15. Formularul de contact (adăugată în Faza 16c)

Pagina `/contact` are un formular (nume, email, telefon și subiect opționale, mesaj) cu o bifă de informare nepre-bifată și obligatorie. Mesajul se salvează în baza de date a magazinului (fără adresa IP și fără user-agent), îl vede doar personalul cu drept de citire a mesajelor, se trimite și ca email intern adreselor magazinului și se șterge definitiv după un termen setabil (implicit 365 de zile). Nu folosim servicii externe anti-spam. Textul de informare de acum e PROVIZORIU și nu are link spre politica de confidențialitate (pagina apare în Faza 16d).

**15.1. Temeiul legal și textul de informare.** Pe ce temei prelucrăm datele din formular (consimțământ, interes legitim, demersuri la cererea persoanei înainte de un contract)? Ce trebuie să spună textul de lângă formular (operator, scop, durata păstrării, drepturile persoanei, destinatari, linkul către politica de confidențialitate care apare în 16d)?

Răspuns:

**15.2. Durata păstrării.** 12 luni de păstrare (implicit, setabil între 30 de zile și 5 ani) sunt acceptabile? Trebuie termene diferite pentru mesaje care țin de o comandă sau de o reclamație?

Răspuns:

**15.3. Bifa de consimțământ.** E necesară o bifă separată, obligatorie, sau este suficientă informarea de lângă formular, fără bifă? Dacă bifa rămâne, salvăm pe mesaj momentul și versiunea textului: e suficient ca dovadă?

Răspuns:

**15.4. Date sensibile trimise din greșeală.** Ce spunem în formular și ce facem când cineva scrie în mesaj date sensibile (sănătate, acte de identitate, date de card)? Trebuie un avertisment lângă câmpul «Mesaj»?

Răspuns:

**15.5. Email de confirmare către expeditor.** Acum NU trimitem un email de confirmare celui care a scris. Dacă am trimite unul, ar schimba ceva (temei, informare, risc de folosire a formularului pentru a trimite mesaje către adrese străine)?

Răspuns:

**15.6. Exportul și ștergerea datelor.** La o cerere de acces sau de ștergere, mesajele de contact se caută după adresa de email; din admin se pot șterge toate mesajele unei adrese. Trebuie incluse și în «Descarcă datele» și în ștergerea contului de client? Ștergerea din baza de date acoperă și copiile ajunse în căsuța de email internă a magazinului: ce scriem în politică despre acestea?

Răspuns:

## 16. Pagini legale, consimțământ și cookie-uri (adăugată în Faza 16d)

Magazinul primește pagini legale cu versiuni: fiecare publicare creează o versiune nouă, versiunile publicate nu se mai pot modifica sau șterge, iar comanda reține ce versiune a Termenilor și a Politicii de confidențialitate a acceptat clientul. Aplicația generează doar **ciorne** precompletate cu datele firmei, marcate «de revizuit de avocat»; nimic nu se publică fără bifa «revizuit juridic». Textele finale vin de la avocat.

**16.1. Paginile obligatorii.** Avem șase pagini: Termeni și condiții, Politica de confidențialitate, Politica de cookie-uri, Politica de retur (cu un formular-model de retragere, de imprimat), Drepturile persoanei vizate și ANPC / SAL. Pentru un magazin ca al nostru lipsește vreuna obligatorie (de exemplu informații precontractuale la distanță, livrare și plată, garanții)? Ce trebuie să apară pe pagina ANPC / SAL? E suficient formularul de retragere ca secțiune de pagină, sau trebuie și un fișier de descărcat sau un formular online?

Răspuns:

**16.2. Produsele digitale și dreptul de retragere.** Ce trebuie să spună Termenii și politica de retur despre conținutul digital livrat imediat și despre renunțarea la dreptul de retragere (bifa separată, vezi 5.2 și 12.1)?

Răspuns:

**16.3. Acordul de la comandă.** Azi e o singură bifă, nepre-bifată: «Am citit și sunt de acord cu Termenii și condițiile și cu Politica de confidențialitate.» E corect să fie o singură bifă pentru amândouă, sau politica de confidențialitate se doar aduce la cunoștință, separat de acceptarea Termenilor? Ce formulare recomandați?

Răspuns:

**16.4. Crearea contului.** La înregistrare nu cerem și nu salvăm nicio acceptare a Termenilor sau a politicii de confidențialitate. E nevoie de un consimțământ sau de o informare separată? Ce dovadă trebuie păstrată?

Răspuns:

**16.5. Ce date prelucrăm, pe ce temei și cât timp.** Comenzile și facturile (azi 10 ani pentru conturile anonimizate, setare), conturile de client, mesajele de contact (implicit 365 de zile), cererile «Anunță-mă» (până la trimitere sau 90 de zile), jurnalul de accesări la produsele digitale (IP și user-agent 180 de zile), jurnalul de audit din administrare (nu se șterge, vezi 3.1). Sunt temeiurile și termenele corecte? Ce trebuie scris în politica de confidențialitate pentru fiecare?

Răspuns:

**16.6. Cookie-urile strict necesare.** Aplicația scrie doar cookie-uri proprii: coșul de oaspete (vezi 3.4), accesul la pagina de confirmare a comenzii (2 ore), alegerea despre cookie-uri (12 luni) și sesiunea de autentificare (client și administrare). Lista exactă, cu durate, se generează din cod în ciorna politicii de cookie-uri. Sunt toate strict necesare? E suficientă formularea pentru cookie-ul coșului de oaspete?

Răspuns:

**16.7. Date păstrate în browser, în afara cookie-urilor.** Formularul de comandă își ține ciorna în memoria locală a browserului (nume, email, telefon, adrese), ca să nu se piardă la reîncărcare; se șterge după plasarea comenzii. Administrarea reține acolo tema și bara laterală. E nevoie de consimțământ sau de mențiune în politica de cookie-uri? Cât timp e acceptabil să rămână o ciornă neterminată?

Răspuns:

**16.8. Mecanismul de consimțământ.** Implicit tot ce nu e strict necesar e refuzat; «Refuz» și «Acceptă tot» sunt la fel de vizibile; alegerea se ține 12 luni într-un cookie propriu, cu versiune (la categorii noi bannerul reapare); retragerea e din subsol. Nu păstrăm pe server o dovadă a alegerii. Respectă cerințele? E nevoie de o dovadă păstrată de noi?

Răspuns:

**16.9. Consent Mode v2.** Când vor exista etichete Google (măsurare, reclame), le pornim doar după acord, cu starea implicită «refuzat» pentru toate semnalele. E suficient, sau există cerințe suplimentare pentru România?

Răspuns:

**16.10. Politica de retur.** Ce trebuie să conțină pentru produsele voluminoase și paletizate (cine suportă transportul, condițiile de ridicare, vezi 11.1), produsele «La comandă» (vezi 1.6), conținutul digital și voucherele cadou (vezi 14.1)?

Răspuns:

**16.11. Dovada versiunii acceptate.** Pe comandă salvăm textul bifei, numerele versiunilor și momentul; textul integral al versiunilor rămâne în aplicație și nu se poate modifica. E suficientă dovada? Trebuie păstrate și IP-ul sau alte date (vezi 7.2)? Cât timp păstrăm versiunile vechi ale paginilor?

Răspuns:

**16.12. Intrarea în vigoare.** O versiune intră în vigoare în momentul publicării; nu se poate programa pentru o dată viitoare. E nevoie de intrare în vigoare programată (de exemplu schimbări anunțate clienților cu un termen înainte)?

Răspuns:

**Puncte de consimțământ din aplicație** (starea de la începutul Fazei 16d, citită din cod; ce se schimbă în fază e în ultima coloană).

| Punct | Ce text se arată | Ce se salvează (text, versiune, moment) | Unde | În Faza 16d |
| --- | --- | --- | --- | --- |
| Comandă | «Am citit și sunt de acord cu Termenii și condițiile și cu Politica de confidențialitate.», bifă obligatorie, cu legături | text, versiune (`provizoriu-1`) și moment | pe comandă (`termsConsentText`, `termsConsentVersion`, `termsAcceptedAt`) | cu ambele pagini publicate, textul numește versiunile, iar versiunea salvată devine `terms=<N>;privacy=<M>` |
| Oferta de plată (link) | aceeași bifă ca la comandă | la fel, pe comanda creată la plată | pe comandă | la fel ca la comandă |
| Produse digitale | bifă separată; textul din setare (`digital.consentText`) sau cel implicit, provizoriu | text, versiune și moment | pe comandă (`digitalConsentText`, `digitalConsentVersion`, `digitalConsentAt`) | neschimbat |
| Voucher cadou | bifă separată; textul din setare (`vouchers.consentText`) sau cel implicit, provizoriu | text, versiune și moment | pe comandă (`voucherConsentText`, `voucherConsentVersion`, `voucherConsentAt`) | neschimbat |
| Formularul de contact | «Sunt de acord ca <firma> să folosească datele de mai sus doar ca să îmi răspundă la mesaj. Mesajul se păstrează cel mult N zile, apoi se șterge definitiv.» | versiunea textului și momentul; **textul nu se salvează** | pe mesaj (`consentTextVersion`, `consentAt`) | legătură spre politica de confidențialitate când e publicată; versiunea devine `privacy=<M>` |
| «Anunță-mă când revine» | «Sunt de acord să primesc un singur email când produsul revine în stoc.» și o frază despre ștergerea adresei | **nimic despre acord** (doar adresa, varianta și momentul cererii; rândul se șterge după trimitere sau la termen) | — | doar legătura spre politica de confidențialitate când e publicată; dovada versiunii rămâne lipsă |
| Crearea contului | niciun text de acord, nicio bifă | nimic | — | neschimbat |
| «Oferte și noutăți» (din cont) | «Vreau să primesc oferte și noutăți pe email», cu «Implicit oprit. Te poți răzgândi oricând.» | decizia, momentul și textul «Vreau să primesc pe email oferte și noutăți de la magazin. Mă pot dezabona oricând din cont.» (**altă formulare decât cea arătată**) | preferințele contului (`customer_preference`) | neschimbat |
| Cookie-uri | bannerul cu «Refuz», «Acceptă tot», «Preferințe» | alegerea și versiunea ei, doar în cookie-ul din browser; nimic pe server | dispozitivul vizitatorului | legătura spre politica de cookie-uri doar când e publicată |

## 17. Recenzii (adăugată în Faza 17b)

Recenziile de produs sunt o funcție opțională (flag-ul `reviews`, oprit implicit). Orice client cu cont și cu emailul verificat poate scrie o recenzie (stele de la 1 la 5, titlu opțional, text simplu, fără fotografii). Insigna «Achiziție verificată» o primesc doar cei care au cumpărat produsul din magazin (comandă livrată și neanulată; la produse digitale, un drept de acces acordat); calculul se face pe server, clientul nu o poate cere. Fiecare recenzie apare public abia după aprobarea magazinului (pre-moderare). Se publică și recenziile negative: o recenzie se respinge doar pentru unul dintre motivele dintr-o listă fixă (abuziv, date personale, spam, în afara subiectului, duplicat, suspectat fals), niciodată după numărul de stele. Autorul vede motivul respingerii în contul lui. Numele afișat e «Prenume și inițială» sau «Anonim», la alegerea clientului; emailul și comanda nu se arată. Magazinul poate răspunde public. După livrare, magazinul trimite o singură cerere de recenzie pe email, clienților cu cont, cu link de dezabonare. Textul de informare din vitrină («Cum verificăm recenziile») e o setare cu un implicit PROVIZORIU, marcat ca ciornă pentru avocat.

**17.1. Textul de informare despre recenzii (Directiva Omnibus).** Ce trebuie să spună exact magazinul despre cum sunt verificate și moderate recenziile, inclusiv dacă provin de la cumpărători reali și cum se verifică acest lucru (în aplicație: legătura cu o comandă livrată)? Textul provizoriu spune că recenziile se publică după moderare, că se publică și cele negative, că insigna înseamnă că autorul a cumpărat produsul din acest magazin și că magazinul nu oferă stimulente pentru recenzii. Unde trebuie afișat (lângă rezumatul de stele, lângă listă, în pagina legală)? Este suficient un text scurt cu trimitere la o pagină legală?

Răspuns:

**17.2. Recenzii false și stimulente.** Ce interdicții trebuie spuse clientului și ce obligații are magazinul (să nu publice sau să nu comande recenzii false, să nu ofere stimulente pentru recenzii pozitive)? Se poate oferi un stimulent (de exemplu puncte de loialitate) pentru o recenzie, cu condiția să nu depindă de conținutul ei, sau trebuie evitat cu totul? În aplicație NU oferim niciun stimulent.

Răspuns:

**17.3. Numele afișat.** Afișăm «Prenume și inițială» (de exemplu «Maria P.») sau «Anonim», la alegerea clientului, salvat ca instantaneu la scriere. E suficient, sau trebuie un temei sau o informare separată pentru publicarea prenumelui? Ce se întâmplă dacă un client cere ascunderea numelui după publicare?

Răspuns:

**17.4. Ștergerea contului și recenziile.** Ștergerea contului anonimizează contul (comenzile rămân neschimbate, vezi 3). Ce se face cu recenziile publicate: (a) se șterg împreună cu contul și se reface media, sau (b) se păstrează textul, cu autorul anonimizat? Recenzia poate rămâne publică fără consimțământul autorului după ștergerea contului? (Decizia tehnică se ia în aplicație doar după răspuns sau după o decizie a proprietarului.)

Răspuns:

**17.5. Cererea de recenzie pe email.** După livrare trimitem o singură cerere de recenzie, doar clienților cu cont și cu emailul verificat, cu link de dezabonare în fiecare mesaj. Pe ce temei se poate trimite (Legea 506/2004, art. 12 alin. 2, clientul existent și produse similare, sau doar cu acord)? Este un mesaj comercial sau unul de serviciu? Ce text trebuie să conțină (identitatea expeditorului, dreptul de opoziție, link de dezabonare)? Se poate trimite clienților care nu au bifat «oferte și noutăți» (vezi 3)? Dezabonarea de la cererile de recenzie trebuie să oprească și alte mesaje?

Răspuns:

**17.6. Durata păstrării.** Cât păstrăm o recenzie publicată, una respinsă și starea cererii de recenzie (cine a primit cererea, cine s-a dezabonat)? Există un termen maxim?

Răspuns:

**17.7. Recenzii de la minori.** Un cont poate fi creat de un minor; recenziile lui se publică? Trebuie o verificare a vârstei sau o regulă în termeni?

Răspuns:

**17.8. Dreptul la replică al magazinului.** Magazinul poate răspunde public (răspunsul apare etichetat cu numele magazinului, doar cât timp recenzia e publicată). Există restricții despre ce poate conține răspunsul (de exemplu date despre comanda clientului)? Poate magazinul retrage o recenzie publicată pentru că e neadevărată (motivul «suspectat fals»), și ce dovadă trebuie păstrată?

Răspuns:

## 18. Newsletter și coș abandonat (adăugată în Faza 17c)

Două funcții opționale, oprite implicit (flag-urile `newsletter` și `abandonedCart`). **Newsletter:** înscriere din subsolul magazinului, dintr-o bifă neprebifată la comandă sau din contul clientului; după înscriere se trimite un email de confirmare (dublu opt-in), iar abonarea devine activă abia după ce adresa e confirmată; fiecare email de marketing are link de dezabonare cu un click, valabil oricând; după confirmare abonatul primește un cupon de bun venit (cod unic, o singură folosire, doar la prima comandă, cu valabilitate limitată). Campaniile NU se trimit din aplicație (se trimit dintr-o unealtă externă, din lista exportată de aici). **Coș abandonat:** până la trei emailuri de reamintire (implicit după 1 oră, 24 de ore și 72 de ore), doar către clienți cu cont care au bifat în cont «oferte și noutăți»; nu se trimit oaspeților și nu se mai trimit după ce clientul plasează o comandă; emailul nu conține prețuri sau cupon. Textul acordului din cont se extinde în aplicație la: «Vreau să primesc pe email oferte, noutăți și mementouri despre produsele rămase în coș. Mă pot dezabona oricând.» (propunere, de validat). Decizia fiecărui client se salvează cu textul EXACT arătat atunci.

**18.1. Textul acordului pentru mementourile de coș.** Acordul existent din cont spune «oferte și noutăți». Acoperă și mementourile despre produsele rămase în coș, sau trebuie un acord separat? Este suficient textul nou propus mai sus («Vreau să primesc pe email oferte, noutăți și mementouri despre produsele rămase în coș. Mă pot dezabona oricând.»)? Cum se tratează un client care a dat acordul cu textul vechi (nu avem încă date reale de producție, dar trebuie hotărât înainte de lansare): rămâne valabil doar pentru ce spunea textul vechi, sau trebuie reconfirmat?

Răspuns:

**18.2. Dublu opt-in.** Emailul de confirmare e un mesaj de serviciu sau unul comercial? Ce trebuie să conțină (identitatea magazinului, scopul, cum ignori mesajul)? Cât timp e valabil linkul de confirmare (propunem 7 zile, setabil)? Ce se întâmplă cu o adresă rămasă neconfirmată: se păstrează cât timp, se șterge când?

Răspuns:

**18.3. Cuponul de bun venit ca stimulent pentru acord.** Este permis să oferim un cupon (reducere procentuală, o singură folosire, doar la prima comandă, valabilitate limitată) pentru înscrierea la newsletter? Ce informare trebuie făcută la înscriere (condițiile cuponului, faptul că reducerea e condiționată de confirmarea abonării)? Se acordă și celor care se dezabonează imediat după ce au folosit cuponul?

Răspuns:

**18.4. Înregistrare minimă după dezabonare (lista de suprimare).** După dezabonare păstrăm rândul abonatului, cu starea «Dezabonat» și momentul, ca să nu mai trimitem mesaje și să putem dovedi că am respectat cererea. Este permis și suficient? Cât timp putem păstra această înregistrare? La cererea de ștergere a datelor, ștergem complet abonatul (decizia propusă: ștergere completă la cerere, fără listă de suprimare; o reînscriere cere un nou dublu opt-in); este acceptabil, sau trebuie păstrat un minim (de exemplu o amprentă a adresei) ca adresa să nu fie reînscrisă fără acordul ei?

Răspuns:

**18.5. Antet și link de dezabonare în fiecare email.** Fiecare email de marketing (bun venit, mementouri de coș) are în subsol linkul de dezabonare cu un click, valabil oricând, și, dacă sistemul de emailuri o permite, antetul tehnic `List-Unsubscribe`. Ce alte mențiuni trebuie să conțină (identificarea expeditorului: denumire, sediu, CUI; motivul pentru care primește mesajul)? Dezabonarea de la marketing trebuie să oprească și cererile de recenzie (17.5), sau pot rămâne separate (cum sunt acum, cu explicație în pagina de dezabonare)?

Răspuns:

**18.6. Bifa de la comandă.** La finalizarea comenzii, o bifă separată, neprebifată: «Vreau să primesc pe email oferte și noutăți» (sau textul propus la 18.1). Poate fi folosită pentru abonare, separat de acceptarea Termenilor? Pentru un oaspete, bifa duce tot la dublu opt-in (nu devine abonat până nu confirmă). Pentru un client cu cont și email verificat, bifa din comandă ține loc de confirmare, pentru că emailul e deja verificat; este acceptabil?

Răspuns:

**18.7. Coșul abandonat ca mesaj comercial.** Reamintirea despre produsele din coș, către un client cu cont, este un mesaj comercial care cere acord (cum presupunem), sau poate fi considerată comunicare legată de o relație existentă? Câte mementouri sunt rezonabile (propunem 3 pe episod și cel mult o serie la 7 zile)? Putem pomeni numele produselor din coș în email (da, dar fără prețuri)?

Răspuns:

**18.8. Ce se întâmplă cu datele la ștergerea contului.** La ștergerea contului ștergem și abonarea la newsletter și mementourile de coș ale clientului, în aceeași operație cu anonimizarea (fără să rămână adresa de email într-un rând). Exportul datelor include abonarea (starea, sursa, momentele, textul acordului) și mementourile trimise. E suficient?

Răspuns:

---

## 19. Analytics și feed (adăugată în Faza 17d)

Două funcții opționale, oprite implicit (flag-urile `analytics` și `merchantFeed`). **Analytics:** Google Analytics 4 (GA4), încărcat DOAR după ce vizitatorul acceptă categoria «analitice» din bannerul de cookie-uri; înainte de acord nu se încarcă niciun script, nu se setează niciun cookie și nu pleacă nicio cerere către Google; după retragerea acordului scriptul se oprește. Se trimit evenimente de comerț (vizualizare produs, adăugare în coș, început de comandă, comandă plasată) cu produsele, prețurile publice și numărul comenzii, FĂRĂ email, nume, telefon, adresă, identificator de client sau cod de cupon. Nu se trimite nimic din zona de administrare. **Feed:** un fișier public cu produsele magazinului (identificator, titlu, descriere, preț public, disponibilitate, imagini, marcă, cod EAN), pe care Google Merchant Center îl citește periodic; conține doar date despre produse, fără date despre clienți.

**19.1. Acordul pentru GA4 și formularea din banner.** Categoria «analitice» din bannerul de cookie-uri acoperă GA4? Cum trebuie formulată descrierea categoriei (ce se măsoară, de către cine, cât timp) ca acordul să fie informat? Cookie-urile `_ga` și `_ga_*` apar în lista afișată vizitatorilor, cu scopul și durata (propunem 2 ani, durata implicită Google, sau mai puțin dacă se poate seta): sunt suficiente aceste mențiuni?

Răspuns:

**19.2. Acordul de prelucrare a datelor cu Google.** Folosirea GA4 face din Google un împuternicit al magazinului. Ce trebuie semnat sau acceptat (termenii de prelucrare a datelor din contul Google Analytics)? Cine îl acceptă: proprietarul magazinului, în contul lui? Trebuie menționat în politica de confidențialitate (destinatari, scop, temei)?

Răspuns:

**19.3. Transferul de date în afara UE.** Datele de măsurare pot ajunge la Google în afara Uniunii Europene. Ce temei se menționează (clauze contractuale standard, cadrul de confidențialitate UE–SUA) și ce trebuie spus vizitatorului? Este nevoie de o evaluare a impactului transferului?

Răspuns:

**19.4. Durata de păstrare a datelor în GA4.** GA4 permite 2 sau 14 luni pentru datele la nivel de eveniment. Propunem 2 luni (minimul). Este rezonabil, iar ce durată trebuie scrisă în politica de confidențialitate?

Răspuns:

**19.5. Google Signals și personalizarea reclamelor.** Propunem dezactivarea Google Signals și a personalizării reclamelor în contul GA4 (nu folosim reclame în această fază), iar semnalele Consent Mode pentru reclame rămân «refuzat» mereu. E suficient, sau trebuie o mențiune separată?

Răspuns:

**19.6. Numele afișat al autorilor de recenzii în datele structurate.** Paginile de produs pot conține, pentru crawlere (Google), recenziile aprobate afișate pe pagină, cu numele afișat ales de client (nu emailul) și data. Trebuie informat clientul, la scrierea recenziei, că numele afișat apare și în datele citite de motoarele de căutare? Ce formulare propuneți pentru formularul de recenzie?

Răspuns:

**19.7. Politica de retur și de livrare cerute de Merchant Center.** Google Merchant Center cere ca magazinul să aibă pagini publice cu politica de retur și de livrare și datele firmei. Ce trebuie să conțină, minim, politica de retur (termenul de 14 zile, cine suportă costul, condițiile) și cea de livrare (zone, termene, costuri) ca să corespundă și legii, și cerințelor Google? Costul transportului NU se pune în feed (depinde de greutate și dimensiuni), ci se configurează în contul Merchant Center: se poate afirma acolo un cost care diferă de cel din pagina de livrare a magazinului?

Răspuns:

**19.8. Memoria locală a browserului pentru dedublarea comenzii.** Ca evenimentul «comandă plasată» să plece o singură dată, după acordul pentru cookie-uri analitice păstrăm în memoria locală a browserului (nu în cookie) numerele ultimelor 50 de comenzi trimise (cheia «ecom:ga4:purchases», fără date personale). Intră sub aceeași regulă de acord ca cookie-urile analitice? Trebuie menționată în politica de cookie-uri, la «Date păstrate în browser, în afara cookie-urilor»?

Răspuns:

## 20. Cerințele din 2026 (adăugată în mini-faza `cerinte-legale`)

**20.1. Mărimea pictogramei SAL.** Ordinul ANPC 270/2026 cere o pictogramă de 250 × 50 px, iar fișierul oficial de pe anpc.ro («PICTOGRAMA SAL ONLINE», descărcat la 2026-12-26) are 201 × 50 px. Îl afișăm nemodificat, la mărimea lui, într-o zonă de 250 × 50 px. E suficient, sau există un alt fișier care trebuie folosit?

Răspuns:

**20.2. Notificarea despre garanție în emailul de confirmare.** Ghidul Comisiei spune că notificarea ar trebui inclusă și în emailul de confirmare. Acum punem în email o frază despre cei doi ani, o legătură spre notificarea de pe site și una spre «Your Europe». Trebuie imaginea în corpul emailului sau atașată?

Răspuns:

**20.3. Afișarea la clic.** Pe pagina de produs și în checkout se vede fraza «Drepturile tale privind garanția legală (minimum 2 ani)», iar notificarea apare la clic (una dintre variantele din ghidul Comisiei). E suficient de «vizibil»?

Răspuns:

**20.4. Păstrarea declarațiilor de retragere.** Declarația (nume, email, numărul comenzii, produsele) se păstrează ca dovadă și rămâne și după ștergerea contului clientului. Cât timp trebuie păstrată și trebuie menționată separat în politica de confidențialitate?

Răspuns:

**20.5. Declarații care nu se potrivesc cu o comandă.** Înregistrăm orice declarație (comandă negăsită, email diferit, termen depășit, produs exceptat) și trimitem confirmarea de primire, fără să spunem public dacă există comanda. Formularea din email e potrivită? Trebuie răspuns separat când declarația nu produce efecte?

Răspuns:

**20.6. Adresa paginii ANPC.** Pagina legală a rămas la adresa `/anpc-sal-sol` (fixată în baza de date), deși nu mai pomenește platforma SOL. E o problemă?

Răspuns:

**20.7. Garanția legală în Termeni.** Ciorna spune acum «minimum doi ani de la livrare» pentru bunuri și pomenește conținutul digital. Restul secțiunii (bunuri de ocazie, garanția comercială) rămâne de completat de tine.

Răspuns:
