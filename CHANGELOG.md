# Jurnal de modificări

Fiecare versiune are o secțiune `## [versiune] - data`. Ecranul «Setări» → «Actualizări» o citește de aici.
Un salt de versiune majoră (prima cifră) poate cere pași în plus: îi găsești la secțiunea versiunii.

## [0.8.0] - 2027-01-01

### Copii de siguranță

- **Pe server se păstrează acum ultimele 3 copii zilnice (în loc de 7).** Și la o instalare existentă: la prima copie de după actualizare, cele mai vechi de trei se șterg. Dacă vrei să le păstrezi, copiază-le înainte pe calculator.
- **Nou, opțional: copii criptate în Google Drive** (`scripts/drive.sh`): baza de date zilnic (ultimele 30), fotografiile o singură dată fiecare, restaurare pe un server nou. Pașii sunt în instrucțiuni, capitolele 13 și 14. Pe un server pregătit cu o versiune mai veche instalezi o dată `rclone` (capitolul 13).
- Avertisment pe «Panou» și pe email când trimiterea în Drive eșuează, întârzie peste 36 de ore sau contul e aproape plin.

### Instrucțiuni

- Capitolul de email spune tot drumul pentru adrese pe domeniul tău: primire (Cloudflare), trimiterea magazinului (Brevo), răspunsul din Gmail, SPF/DKIM/DMARC, probă și limite.
- Actualizarea nu schimbă structura bazei de date.

## [0.7.8] - 2026-12-31

### Oferte de plată

- Dacă stocul, prețul sau produsul se schimbă exact în clipa în care clientul plătește o ofertă, oferta trece în «nu mai poate fi plătită», iar magazinul primește notificarea. Înainte, în unele cazuri, clientul vedea doar o eroare și oferta rămânea deschisă, fără notificare.
- Motivul scris în istoricul ofertei este cel real (stoc, preț sau produs).

### Exemple neutre

- Meniul din previzualizarea «Aspect», textul implicit de garanție («Garanție legală de conformitate.»), datele de probă din previzualizarea emailurilor, rândurile de exemplu din șablonul de import și textele de ajutor din administrare nu mai țin de un anumit domeniu.
- Ce ai salvat deja în magazin nu se modifică.
- Actualizarea nu schimbă baza de date.

## [0.7.7] - 2026-12-31

### Exemplu neutru în previzualizarea din «Aspect»

- «Aspect» (și pasul «Aspect» din asistentul de instalare): titlul, textul și cele două produse din exemplul de previzualizare nu mai țin de un anumit domeniu.
- Actualizarea nu schimbă baza de date.

## [0.7.6] - 2026-12-31

### Erori de pagină la încărcare

- Administrare, «Produse»: data din «Actualizat» se scrie în fusul magazinului. Înainte, între miezul nopții și primele ore ale dimineții, pagina putea da o eroare la încărcare și data se schimba de la o zi la alta.
- Administrare, «Actualizări»: datele se scriu la fel, în fusul magazinului.
- Asistentul de instalare, pasul «Aspect»: reîncărcarea pasului nu mai dă eroare.
- Actualizarea nu schimbă baza de date.

## [0.7.5] - 2026-12-31

### Formularele din asistentul de instalare și din administrare

- Asistentul de instalare: niciun pas nu mai poate fi trimis înainte ca pagina să fie gata, deci codul de instalare și parola proprietarului nu mai ajung în adresa paginii.
- Administrare: niciun formular nu mai poate fi trimis înainte ca pagina să fie gata, deci ce ai completat nu se mai pierde. Până atunci câmpurile apar estompate, o clipă.
- Actualizarea nu schimbă baza de date.

## [0.7.4] - 2026-12-30

### Contact și stabilitatea paginilor

- Formularul de contact nu mai poate fi trimis înainte ca pagina să fie gata, deci datele nu mai ajung în adresa paginii.
- Reparată o eroare care apărea uneori după construirea aplicației: o pagină răspundea cu eroare (de exemplu «Produse» → «Import NIR») până la o nouă construire.
- Actualizarea nu schimbă baza de date.

## [0.7.3] - 2026-12-30

### Finisaje dinainte de deschiderea magazinului

- La crearea contului, clientul bifează acordul pentru Termeni și condiții și Politica de confidențialitate. Se salvează data, textul acceptat și versiunea lui. Conturile existente rămân fără.
- Pagina de retur nu se mai poate publica fără titlul «Formular de retragere».
- Când «Adaugă în coș» e refuzat (de exemplu stocul tocmai s-a terminat), clientul vede motivul pe ecran.
- «Anunță-mă când revine» nu se mai poate trimite înainte ca pagina să fie gata, deci emailul nu mai ajunge în adresa paginii.
- Cu funcția «Cereri de instalare» oprită, bifa de instalare nu mai apare la finalizarea comenzii.
- Clientul autentificat vede cu ce cont comandă, iar emailul lui e completat.
- Resetarea parolei: un link nou le anulează pe cele vechi.
- Dezabonarea de la cererile de recenzie se face apăsând un buton, nu la simpla deschidere a linkului.
- Actualizări de securitate ale componentelor (autentificare, descrieri de produs, baza de date).
- Actualizarea adaugă trei coloane pe conturi (acordul de la înregistrare). Datele existente nu se schimbă.

## [0.7.2] - 2026-12-30

### Textele emailurilor se schimbă din administrare

- «Editor pe site» → «Antet, meniu, subsol și texte» → «Toate textele», zonele «Emailuri»: subiectele, titlurile, frazele și butoanele emailurilor către client, numele metodelor de plată, «Gratuit», linia de cupon și de voucher, motivele de anulare, numărul de zile și de puncte. Un text lăsat gol revine la cel din cod.
- Numele transportului («Ridicare personală», «Transport paletizat») schimbat de tine apare la fel în magazin și în emailuri; emailul de comandă are și rândul «Transport».
- Previzualizarea din «Șabloane email» și emailurile de test arată textele publicate.
- Textele cerute de lege (retragerea, garanția, reclamațiile, mențiunile de preț și TVA, dezabonarea, condițiile legale ale voucherului) rămân fixe.
- «Setări» → «Facturare»: o denumire de rând lăsată goală revine la cea implicită. Facturile deja emise nu se schimbă, factura făcută din proformă păstrează denumirile proformei, iar stornoul le folosește pe ale facturii.
- Actualizarea nu schimbă baza de date; textele pe care le-ai schimbat rămân.

## [0.7.1] - 2026-12-29

### Textele care nu se puteau schimba și o legătură mai ușor de citit

- Cele trei mesaje de voucher de la finalizarea comenzii, numele transportului paletizat și al ridicării, cuvintele pentru puncte și zile și mesajele formularului de contact se schimbă acum din «Editor pe site», ca restul textelor.
- Pe tema «Piatră și apă», legătura «Politica de cookie-uri» din bara de cookie-uri are un contrast mai bun.
- Actualizarea nu schimbă baza de date; textele pe care le-ai schimbat rămân.

## [0.7.0] - 2026-12-29

### Editezi meniul, antetul, subsolul, logo-ul și textele magazinului

- «Magazinul meu» → «Editor pe site» → «Antet, meniu, subsol și texte»: vezi magazinul în tema aleasă, apeși un text și îl schimbi, sau îl cauți în lista tuturor textelor. Orice text schimbat poate reveni la original.
- Meniurile (intrări noi, redenumite, mutate, ascunse, șterse), logo-ul (și cel pentru fundal închis), textele antetului și ale subsolului și coloanele subsolului se schimbă din același loc.
- Textele cu o parte variabilă (număr, preț, nume) păstrează variabila; dacă lipsește, primești un mesaj.
- Textele cerute de lege (retragerea din contract, garanția, SAL, ANPC, consimțămintele, mențiunile de preț și de comandă) se văd, dar nu se schimbă.
- Nimic nu se vede public până la «Publică». Poți renunța sau readuce una din ultimele 20 de variante. Un meniu schimbat între timp din ecranul «Meniuri» nu e suprascris fără să fii întrebat.
- Emailurile rămân la «Șabloane email», culorile și fonturile la «Aspect».
- Actualizarea adaugă o tabelă (ciorna și ce ai publicat). Textele, meniurile și paginile existente rămân neschimbate; textele pe care nu le-ai schimbat urmează versiunile viitoare.

## [0.6.0] - 2026-12-29

### Editezi direct pe pagină

- «Magazinul meu» → «Editor pe site»: vezi pagina ca vizitatorul, în tema aleasă, apeși un text sau o fotografie și o schimbi. Secțiunile și elementele se adaugă, se copiază, se ascund, se mută și se șterg.
- Aspect pe secțiune, din variante fixe: fundal, poziția fotografiei, alinierea, spațiul de deasupra și dedesubt.
- Nimic nu se vede public până la «Publică». Poți renunța la modificări sau readuce una din ultimele 20 de variante publicate.
- Dacă aceeași pagină e schimbată în două locuri, a doua salvare e oprită, nu o suprascrie pe prima.
- Din magazin, personalul cu drept de conținut are butonul «Editează pagina», după ce intră în modul de editare.
- Cookie nou, doar pentru personal (modul de editare), trecut în lista de cookie-uri.
- Actualizarea adaugă o tabelă (variantele publicate). Paginile existente rămân neschimbate.

## [0.5.0] - 2026-12-28

### Restul administrării, așezat din nou

- Pe telefon, listele au rânduri de două linii; restul datelor și acțiunile se deschid la atingerea rândului. Bifele apar după «Selectează», iar importul, exportul și sortarea sunt în «⋯».
- Pe telefon, în liste nu mai sunt câmpuri de editat: se schimbă în panoul rândului sau în fișă, cu aceleași acțiuni.
- Formularele lungi au secțiuni care se închid, cu valoarea principală pe fiecare; la salvare, secțiunea cu greșeala se deschide.
- «Încărcare conținut» are ecranul ei la «Magazinul meu» (nu mai e în «Aspect»).
- În «Roluri», drepturile sunt grupate pe zone.
- Magazinul văzut de clienți nu s-a schimbat. Fără migrări: actualizarea nu schimbă datele.

## [0.4.0] - 2026-12-28

### «Acasă» și «Comenzi», așezate din nou

- «Acasă»: vânzările pe 30 de zile cu comparația, «De rezolvat acum», stocul, ce e de urmărit și starea magazinului. Fiecare cifră duce la lista pe care o numără.
- «Comenzi» pe calculator: tablă pe etape, cu butonul pasului următor pe fiecare fișă; «Tabel» rămâne alături, iar alegerea se ține minte.
- «Comenzi» pe telefon: listă compactă; la atingere, un panou cu rezumatul și acțiunile permise. Bifele apar după «Selectează».
- La «Retururi» și «Facturi» există filtrele «Deschise (încă în lucru)» și «Cu probleme».
- Nicio stare sau tranziție nouă de comandă. Fără migrări: actualizarea nu schimbă datele.

## [0.3.0] - 2026-12-28

### Administrarea arată altfel

- Culorile și colțurile din administrare vin din tema magazinului și se schimbă când salvezi în «Aspect».
- Meniu nou, cu 9 intrări: Acasă, Comenzi, Bani, Produse, Clienți, Promovare, Magazinul meu, Rapoarte, Setări. Nicio funcție nu dispare, adresele paginilor rămân aceleași, iar fiecare vede doar ce are voie.
- «Caută un ecran» în bara de sus (Ctrl K).
- Pe telefon: bară jos (Acasă, Comenzi, Produse, Clienți, Meniu).
- Unde sunt acum: «Aspect» la «Magazinul meu» → «Aspect și temă», «Media» la «Magazinul meu» → «Imagini și fișiere», «Sistem» și «Jurnal de audit» la «Setări».
- Fără migrări: actualizarea nu schimbă datele.

## [0.2.0] - 2026-12-28

### Lucrări, tema «Piatră și apă» și funcțiile din administrare

- A doua temă de aspect, «Piatră și apă», aleasă din «Setări» → «Aspect»; cea de până acum rămâne implicită și neschimbată.
- «Încarcă un pachet de conținut»: pagini, lucrări, fotografii și meniuri dintr-un fișier, ca ciorne, fără să suprascrie ce există.
- Blocuri noi în editorul de pagini (carduri, pași, liste, întrebări, galerie, formular de contact și altele).
- «Lucrări»: portofoliu cu pagini publice, pornit din «Setări» → «Funcții».
- Ecranul «Funcții»: fiecare funcție opțională se pornește și se oprește din administrare.
- Actualizarea aplică singură migrările; nu șterge date.

## [0.1.0] - 2026-12-17

### Prima versiune a pachetului

- Magazin online white-label: vitrină, administrare, comenzi, plăți, livrare, facturare, loialitate, vouchere, recenzii,
  newsletter, SEO și marketing.
- Pachet de producție Docker (`install.sh`, `backup.sh`, `restore.sh`) și asistentul de instalare `/install`.
- Actualizare cu `update.sh`, cu copie de siguranță și revenire automată la eșec; ecranul «Sistem» → «Actualizări».
- Folder de instalare fără cod sursă (imagini exportate), pregătirea unui server Ubuntu 24.04, copie zilnică (ultimele 7),
  descărcare și restaurare a copiei de pe un PC cu Windows prin dublu-clic, instrucțiuni pentru începători.
- Aplicația se conectează la baza de date cu un utilizator care nu poate modifica jurnalul de audit.
- Setare pentru magazinele din spatele Cloudflare; documentele PDF cu linkuri obișnuite se pot încărca.
