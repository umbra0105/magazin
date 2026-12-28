# Jurnal de modificări

Fiecare versiune are o secțiune `## [versiune] - data`. Ecranul «Setări» → «Actualizări» o citește de aici.
Un salt de versiune majoră (prima cifră) poate cere pași în plus: îi găsești la secțiunea versiunii.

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
