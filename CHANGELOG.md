# Jurnal de modificări

Fiecare versiune are o secțiune `## [versiune] - data`. Ecranul «Sistem» → «Actualizări» o citește de aici.
Un salt de versiune majoră (prima cifră) poate cere pași în plus: îi găsești la secțiunea versiunii.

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
