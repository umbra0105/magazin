# Jurnal de modificări

Fiecare versiune are o secțiune `## [versiune] - data`. Ecranul «Sistem» → «Actualizări» o citește de aici.
Un salt de versiune majoră (prima cifră) poate cere pași în plus: îi găsești la secțiunea versiunii.

## [0.1.0] - 2026-12-17

### Prima versiune a pachetului

- Magazin online white-label: vitrină, administrare, comenzi, plăți, livrare, facturare, loialitate, vouchere, recenzii,
  newsletter, SEO și marketing.
- Pachet de producție Docker (`install.sh`, `backup.sh`, `restore.sh`) și asistentul de instalare `/install`.
- Extensii de comportament (folderul `extensions/`, montat doar-citire) și extensii de interfață (la construirea imaginii).
- Actualizare cu `update.sh`, cu copie de siguranță și revenire automată la eșec; ecranul «Sistem» → «Actualizări».
