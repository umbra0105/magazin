/**
 * Arată cum întoarce contul Oblio REAL produsele din nomenclator: unul cu stoc zero, unul fără informații de stoc și un serviciu.
 * DOAR CITIRE (cereri GET; nu creează, nu modifică și nu șterge nimic în Oblio și nu scrie nimic în magazin sau pe disc).
 *
 * ACEST SCRIPT NU RULEAZĂ NICIODATĂ SINGUR (nici în teste, nici în CI, nici din Claude Code). Îl pornește omul, după ce a introdus
 * cheile în admin (Setări → Facturare). Fără `--citeste` doar AFIȘEAZĂ ce ar face, fără să contacteze Oblio.
 *
 *   npm.cmd run facturare:citeste-oblio -- --citeste
 *
 * De ce: documentația publică nu spune cum arată un produs fără stoc. Magazinul presupune varianta prudentă (o lipsă NU e zero,
 * vezi docs/OBLIO-API.md); cu rezultatul de aici se confirmă sau se corectează presupunerea.
 */
import { resolve } from "node:path";
import { loadEnv } from "../../packages/config/src";
import { InvoicingConfigService, readDemoGuardEnv } from "../../packages/core/src";
import { getDb } from "../../packages/db/src";
import { OBLIO_PAGE_SIZE } from "../../packages/integrations/src";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
} catch {
  // fără .env: variabilele vin din mediu
}

const READ = process.argv.includes("--citeste");
const MAX_PAGES = 40;
const EXAMPLES = 3;

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stockOf = (product: Raw): Raw[] | null =>
  Array.isArray(product["stock"]) ? (product["stock"] as unknown[]).filter(isRecord) : null;

const GROUPS: Array<{ title: string; matches: (product: Raw) => boolean }> = [
  {
    title: "Produse cu stoc zero în toate gestiunile",
    matches: (p) => {
      const stock = stockOf(p);
      return (
        stock !== null &&
        stock.length > 0 &&
        stock.every((entry) => /^-?0+([.,]0+)?$/.test(String(entry["quantity"] ?? "")))
      );
    },
  },
  {
    title: "Produse cu listă de stoc goală",
    matches: (p) => stockOf(p)?.length === 0,
  },
  {
    title: "Produse de tip marfă fără nicio informație de stoc",
    matches: (p) => stockOf(p) === null && p["productType"] !== "Serviciu",
  },
  { title: "Servicii", matches: (p) => p["productType"] === "Serviciu" },
];

async function main(): Promise<number> {
  if (!READ) {
    console.log(
      "Acest script citește (doar citire) lista de produse din contul Oblio și arată câteva exemple.\nNu s-a contactat Oblio. Ca să citească, rulează din nou cu --citeste",
    );
    return 0;
  }
  const env = loadEnv();
  const config = new InvoicingConfigService({
    db: getDb(),
    appKey: env.APP_KEY,
    env: readDemoGuardEnv(),
  });
  const account = await config.oblioAccount(undefined, { maxWaitMs: 60_000 });
  if (!account || !(await config.state("oblio")).values["cif"]) {
    console.error(
      "Completează întâi contul Oblio (email, cheie API, firma) în Setări → Facturare.",
    );
    return 2;
  }

  const products: Raw[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await account.readProductPage(page * OBLIO_PAGE_SIZE);
    products.push(...data.filter(isRecord));
    if (data.length < OBLIO_PAGE_SIZE) break;
  }
  console.log(`Produse citite: ${products.length}\n`);
  for (const group of GROUPS) {
    const found = products.filter(group.matches);
    console.log(`== ${group.title}: ${found.length}`);
    for (const product of found.slice(0, EXAMPLES)) {
      console.log(JSON.stringify(product, null, 2));
    }
    console.log("");
  }
  console.log(
    "Exemplele de mai sus sunt datele contului tău: nu le publica. Trimite doar forma lor (ce câmpuri există), nu denumirile și prețurile.",
  );
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(
      "Citirea s-a oprit:",
      error instanceof Error ? error.message : "eroare necunoscută",
    );
    process.exit(2);
  });
