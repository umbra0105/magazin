# Verificarea rotunjirii în Oblio: ghid pas cu pas

**Pentru cine:** o persoană fără cunoștințe de programare. **Cât de important:** fără acest test, magazinul nu trece în LIVE cu facturarea (butonul «Treci în LIVE» e blocat pe server până confirmi testul). **Ce NU face Claude Code:** nu pornește niciodată acest test și nu emite niciun document.

## De ce există testul

Magazinul calculează fiecare linie cu o singură rotunjire (jumătatea de ban se rotunjește în sus) și TVA-ul fiecărei linii din prețul ei cu TVA, iar TVA-ul comenzii e **suma TVA-urilor pe linii**. Nu știm încă dacă Oblio calculează la fel. Dacă între ce a încasat magazinul și ce iese pe factură apare chiar și **1 ban** diferență, trecem la LIVE abia după ce hotărâm cu contabilul ce facem.

Exemplu din magazin: 6,09 mp × 123,45 lei = 751,81 lei (751,8105 rotunjit); coșul de probă 751,81 + 240,00 + 9.490,00 = 10.481,81 lei, cu TVA pe linii 1.819,15 lei (nu 1.819,16, cât ar da TVA-ul extras din total).

Testul emite **proforme**, nu facturi: proforma nu e document fiscal, deci nu ajunge la contabilitate sau la e-Factura.

## Ce trebuie să ai

1. Un cont **Oblio de probă** (de preferat NU contul real al firmei). Documentele emise la test sunt vizibile în acel cont.
2. În contul de probă: o **serie de facturi** (de exemplu «FCT»), o **serie de proforme** (de exemplu «PRF»), cota de TVA de 21% (numele ei, de exemplu «Normala») și **cheia API** (în Oblio: Setări → Date cont).
3. Aplicația pornită, cu contul tău de Owner.

## Pașii

1. Intră în admin → **Setări → Facturare**.
2. La cardul **Oblio** completează emailul contului și cheia API, lasă modul **«Mod test»** și apasă **Salvează**.
3. Mai jos, la **«Contul Oblio: firmă, serii și gestiune»**, apasă **«Citește din contul Oblio»**, alege firma, seria facturilor și seria proformelor, apoi **«Salvează alegerile»**. La cardul Oblio completează și «Numele cotei de TVA din cont» și apasă **Salvează**.
4. Apasă **Testează conexiunea**. Trebuie să apară «Conectat la Oblio (autentificare, CIF și serii verificate)». Dacă nu, corectează datele; nu merge mai departe.
5. Deschide un terminal PowerShell în folderul proiectului și rulează mai întâi **planul** (nu contactează Oblio):

   ```powershell
   npm.cmd run facturare:verifica-rotunjirea
   ```

   Vezi cele 3 comenzi de probă cu totalurile așteptate (10.481,81 lei; 3.743,38 lei; 1.116,81 lei).
6. Rulează **testul propriu-zis** (emite 3 proforme în contul de probă):

   ```powershell
   npm.cmd run facturare:verifica-rotunjirea -- --confirm-cont-de-test
   ```

7. La final apare un **raport**, salvat și în `local-data\verificare-rotunjire\<data>\raport.txt`, împreună cu PDF-urile (dacă Oblio nu dă fișierul direct, raportul scrie linkul documentului).
8. **Compară cu ochiul.** Oblio nu dă prin API totalul unei proforme. Deschide fiecare dintre cele 3 documente și compară cu raportul: fiecare linie, TVA-ul fiecărei linii (cifra din paranteză, «din care TVA»), totalul și TVA-ul total.
9. **Dacă totul coincide la ban:** în **Setări → Facturare**, la cardul Oblio, apasă **«Confirm testul cu cont real»** (conexiunea de test trebuie să reușească în acel moment). Abia apoi butonul **«Treci în LIVE»** devine posibil.
10. **Dacă apare orice diferență** (chiar 1 ban): NU apăsa nimic în plus, NU trece în LIVE. Trimite raportul (nu conține chei) și opțiunile se discută înainte de orice altceva.
11. La final poți anula sau șterge proformele de probă din contul Oblio.

## Ce vezi, în clar

| În raport | Înseamnă |
| --- | --- |
| `DE COMPARAT DE TINE` | Documentul s-a emis; totalul îl verifici tu pe document. |
| `NU s-a putut emite documentul` | Oblio a refuzat proforma (seria, cota de TVA, unitatea «mp»/«sac»/«buc» din cont): corectează în cont sau în Setări → Facturare → «Texte și unități pe factură» și rulează din nou. |

## Siguranță

- Cheile se citesc din setările salvate (criptate) și **nu apar** în raport, în terminal sau în fișiere.
- Scriptul refuză să emită dacă Oblio e în modul LIVE.
- Fără `--confirm-cont-de-test` scriptul doar afișează planul.
- Clientul de pe documentele de probă e fictiv («CLIENT DE PROBA ROTUNJIRE»).
