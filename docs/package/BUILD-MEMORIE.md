# Memoria și timpul build-ului imaginii

**Răspuns scurt: serverul NU construiește nimic. Construiești pachetul pe calculatorul tău
(`node scripts/package/build-package.mjs`) și încarci folderul pe server (`INSTALARE.md`).** Pentru construire dă-i lui
Docker Desktop **6 GB**. Cu 4 GB construirea încape la limită: a reușit la 2026-12-24, dar a căzut de două ori la
2026-12-25 (proba și pachetul final din mini-faza `alerta-copie`).

Folderul pachetului se înlocuiește doar după o construire reușită: pachetul nou se face într-un folder temporar de lângă el,
iar dacă ceva eșuează, cel vechi rămâne cum era.

## Ce ține memoria jos

- cache-ul webpack oprit (doar în imagine: `NEXT_BUILD_LOW_MEMORY=1`);
- cel mult 2 nuclee (`taskset -c 0,1` în `scripts/image-build.sh`) și un singur proces de lucru (`NEXT_BUILD_CPUS=1`);
- heap `--max-old-space-size=2560` (`BUILD_HEAP_MB`);
- imaginile se construiesc pe rând.

## Măsurat la 2026-12-24

| Probă | Rezultat |
| --- | --- |
| etapa de build, container cu 2,9 GB și 1 GB swap, setările de mai sus | reușit în 262 s, memorie proprie la vârf 2,87 GB |
| `build-package.mjs` întreg (Docker Desktop cu 4 GB, cu serviciile de dezvoltare pornite) | reușit, vârf 2,96 GB |
| aceeași etapă fără swap, sau fără oprirea cache-ului webpack | oprit de lipsa memoriei sau blocat peste 20 de minute |

⚠️ O construire care nu încape în memorie poate bloca Docker Desktop mult timp (s-a întâmplat: circa o oră și jumătate,
până a oprit singur procesul). Închide ce consumă memorie înainte de construire.

## Măsurători mai vechi (fără setările de memorie mică)

Pe 12 nuclee, Docker Desktop cu 8 GB, heap 4096 MB: `app` în 327–388 s, cu 6,2–6,8 GB la vârf; `worker` în 84–89 s.
Un VPS de 4 GB simulat (2 nuclee, 3,5 GB) era oprit din lipsă de memorie. Nu s-a încercat construirea pe un VPS real:
nu e nevoie de ea.

## De ce cere atâta memorie

`next build` compilează tot (vitrina, administrarea, zeci de rute) și verifică tipurile; pre-randează apoi paginile statice, citind baza de date, pentru care etapa de build pornește un Postgres de unică folosință (`scripts/image-build.sh`), aruncat la final. Lint-ul nu rulează în imagine (`--no-lint`; îl face CI-ul), ca să ceară mai puțin.

## Cum repeți măsurătoarea

```bash
docker build --target build -t ecom-test-buildstage .
docker run --rm --memory=2900m --memory-swap=3900m -e NEXT_OUTPUT=standalone -e NEXT_BUILD_LOW_MEMORY=1 \
  -e NEXT_BUILD_CPUS=1 -e NODE_OPTIONS=--max-old-space-size=2560 \
  ecom-test-buildstage bash -c 'rm -rf apps/web/.next && bash scripts/image-build.sh'
```

Cod de ieșire 137 = oprit de lipsa memoriei. La final: `docker rmi ecom-test-buildstage`.
