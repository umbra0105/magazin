# Aprobări pentru fazele B și C (mod autonom)

Fazele de modul **B** (autonom cu poartă umană) și **C** (cu punct de control) nu se îmbină în `main` până când **utilizatorul** a scris aici «aprobat» pentru ele, după verificarea manuală a fazei (`docs/20-mod-autonom.md` §3, §5 condiția 6 și §9). Fazele de modul **A** nu au nevoie de aprobare și nu apar aici.

## Regulă: doar utilizatorul scrie aici

**Doar utilizatorul scrie în acest fișier. Claude Code nu scrie și nu modifică niciodată acest fișier** (nici ca să adauge o fază, nici ca să-l formateze, nici la cererea unei alte faze). **Claude Code nu scrie și nu schimbă aprobările.** Poarta de îmbinare nu poate dovedi cine a scris o linie, de aceea regula se păzește în alt fel:

- un test de arhitectură (`approvals-guard`) **pică** dacă un commit al ramurii de fază (`faza-N` sau `redesign-…`) modifică fișierul față de `main`, chiar dacă modificarea a fost anulată mai târziu;
- poarta de îmbinare tratează fișierul din diferența ramurii ca pe un fișier din afara scopului fazei și se oprește (condiția 1).

Aprobarea intră deci în `main` printr-un commit al utilizatorului, făcut de el (nu pe ramura fazei); ramura fazei o preia odată cu `main` (`git merge origin/main`), iar poarta o citește de acolo.

## Format

Câte o linie pentru fiecare fază: `- Faza N: <stare>`. Doar **`aprobat`** (primul cuvânt după două puncte) aprobă faza; orice alt cuvânt (în așteptare, neaprobat, retras) nu. Dacă o fază apare de mai multe ori, **ultima linie decide**. După stare se poate scrie data și o notă.

```
- Faza 9: aprobat, 2026-12-01, verificat comanda cu ramburs
- Faza 9: retras, 2026-12-02, am găsit o problemă la TVA
```

## Stare curentă

Modul B:

- Faza 8: aprobat, 2026-11-18, coș verificat
- Faza 9: aprobat, 2026-11-19, comenzi verificate
- Faza 10: aprobat, 2026-11-19, plăți verificate cu DEMO
- Faza 13: aprobat, 2026-11-22, facturare verificată
- Faza 14b: aprobat, 2026-11-24, produse digitale verificate
- Faza 14c: aprobat, 2026-11-24, checkout digital verificat
- Faza 15: aprobat
- Faza 15b: aprobat
- Faza 15c: aprobat, 2026-12-01, vouchere verificate
- Faza 16d: aprobat, 2026-12-06, pagini legale verificate
- Faza utilizatori-roluri: aprobat, 2026-12-07, utilizatori și roluri verificate
- Faza 17a: aprobat, 2026-12-08, cupoane verificate
- Faza 18a: aprobat, 2026-12-14, securitate verificată
- Faza 18c: aprobat, 2026-12-16, asistentul de instalare verificat
- Faza 19: aprobat, 2026-12-17, actualizări verificate
- Faza 20c: aprobat, 2026-12-22, verificare manuală amânată pentru luna de test
- Faza oblio: aprobat, 2026-12-23, verificare manuală amânată pentru luna de test
- Faza cerinte-legale: aprobat, 2026-12-27, verificare manuală amânată pentru luna de test

Modul C:

- Faza 6: aprobat, 2026-11-16, vitrina verificată
- Faza 7: aprobat, 2026-11-17, vitrina verificată
- Faza 18b: aprobat, 2026-12-16, pachet de producție verificat
- Faza 21: aprobat, 2026-12-24, verificare manuală amânată pentru instalarea pe VPS
- Faza 22: în așteptare
