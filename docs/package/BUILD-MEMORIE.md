# Memoria și timpul build-ului imaginii

Partea din calea standard de instalare (`INSTALARE.md`) e doar concluzia de mai jos; măsurătorile sunt aici pentru referință.

**Răspuns scurt: un VPS de 4 GB NU poate construi imaginea `app` (măsurat). Construiește în altă parte și încarcă imaginile pe server, sau folosește un server de cel puțin 8 GB doar pentru build.**

Build-ul (`next build`) e partea grea; aplicația rulată cere mult mai puțin. Imaginea `worker` se construiește rapid (doar instalarea dependențelor).

## Măsurători

Calculatorul de dezvoltare: 12 nuclee, Docker Desktop cu 8 GB, Node 24.21, fără lint (`--no-lint`), heap `--max-old-space-size=4096`, un singur build o dată.

| Imagine | Timp | Memorie proprie la vârf |
| --- | --- | --- |
| `app` (build la rece, 11 procese de lucru) | 327–388 s | 6,2–6,8 GB (cu cache-ul de fișiere al nucleului: 6,6–7,2 GB) |
| `worker` | 84–89 s | mică (doar `pnpm install`) |

Vârful se înregistrează în ieșirea build-ului (`memorie-build-anon-varf-octeti`).

**Un VPS de 4 GB simulat:** container din etapa de build, 2 nuclee, 3,5 GB de RAM (4 GB minus sistemul și Docker), `CIRCLE_NODE_TOTAL=2` (Next pornește atunci un singur proces de lucru, ca pe un VPS cu 2 vCPU: numărul lui e `os.cpus().length - 1`), build la rece:

| Încercare | Rezultat |
| --- | --- |
| heap 4096 MB, fără swap | **oprit de OOM** după 107 s, în compilare |
| heap 2048 MB, fără swap | **eșuat** după 130 s: «JavaScript heap out of memory» (compilarea cere mai mult de 2 GB de heap) |
| heap 4096 MB, swap permis (4 GB) | oprit de OOM după 165 s; **neconcludent**: mediul de probă (Docker Desktop) nu pune la dispoziție swap real |

Concluzie măsurată: pe 4 GB de RAM, fără swap, build-ul nu se termină nici cu un singur proces de lucru, nici cu heap redus. Dacă ajută un swap generos pe un VPS real (de 4–8 GB), **nu s-a dovedit**; chiar dacă ajută, e lent și fragil, deci nu e calea recomandată. Nemăsurat: memoria exactă necesară pe 2 nuclee (n-am rulat cu mai mult de 3,5 GB, ca să nu pun în pericol calculatorul de probă).

## Ce faci pe un VPS de 4 GB

**Varianta recomandată: construiești în altă parte și încarci imaginile** (calculatorul tău, un server de build de 8 GB sau CI). Imaginile nu conțin secrete și nu depind de domeniu (verificat: fără `APP_KEY`, parole sau `.env` în ele; `APP_URL` se citește la pornire).

Pe mașina de build (cel puțin 8 GB; numele proiectului trebuie să fie `ecom`, ca imaginile să se numească `ecom-app:current` și `ecom-worker:current`; serviciul `migrate` folosește imaginea worker-ului, nu are una proprie):

```bash
./scripts/install.sh --write-env-only --no-caddy --domain build.exemplu.ro --env-file /tmp/build.env
docker compose -p ecom -f docker/docker-compose.prod.yml --env-file /tmp/build.env build app
docker compose -p ecom -f docker/docker-compose.prod.yml --env-file /tmp/build.env build worker
docker save ecom-app:current ecom-worker:current | gzip > ecom-imagini.tar.gz
shred -u /tmp/build.env   # nu e folosit nicăieri altundeva
```

Pe server: copiezi arhiva (`scp`), apoi

```bash
gunzip -c ecom-imagini.tar.gz | docker load
./scripts/install.sh --skip-build --domain magazin.exemplu.ro --email admin@exemplu.ro
```

`--skip-build` folosește imaginile încărcate, în loc să le construiască. (Numele imaginilor și opțiunea sunt dovedite; **transferul `docker save` / `docker load` între două mașini nu s-a încercat**.)

**Variante:** un server de 8 GB (sau mai mult) doar pentru build, apoi redimensionat; sau, pe 4 GB, un swap mare (nedovedit, lent). Un registru de imagini sau un workflow de build în CI sunt o îmbunătățire pentru Faza 21 (nu s-au construit acum).

## De ce cere atâta memorie

`next build` compilează tot (vitrina, administrarea, zeci de rute) și verifică tipurile; pre-randează apoi paginile statice, citind baza de date, pentru care etapa de build pornește un Postgres de unică folosință (`scripts/image-build.sh`), aruncat la final. Lint-ul nu rulează în imagine (`--no-lint`; îl face CI-ul), ca să ceară mai puțin.

## Cum repeți măsurătoarea

```bash
docker build --target build -t ecom-buildstage .
docker run --rm --cpuset-cpus=0,1 --memory=3584m --memory-swap=3584m \
  -e CIRCLE_NODE_TOTAL=2 -e NEXT_OUTPUT=standalone -e NODE_OPTIONS=--max-old-space-size=4096 \
  ecom-buildstage bash -c 'rm -rf apps/web/.next && bash scripts/image-build.sh'
```

Cod de ieșire 137 = oprit de lipsa memoriei. La final: `docker rmi ecom-buildstage` (imaginea etapei de build are câțiva GB).
