/**
 * Browserul probei: fiecare probă primește ferestre noi (vizitator curat sau contul de probă), iar tot ce merge greșit în
 * ele (erori în consolă, răspunsuri 5xx, fișiere lipsă, scrieri spre alt site) se adună în problemele probei. Ferestrele de
 * dialog ale browserului se închid cu «Renunță» (în afară de «pleci de pe pagină?»), iar butoanele care șterg sau
 * restaurează nu se apasă.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  expect as playwrightExpect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

import { httpGet, type HttpReply } from "./http";
import type { ProbeConfig } from "./options";
import type { OpenProbe, ProbeHost } from "./runner";
import { assertSafeClick, isForeignWrite } from "./safety";

export const expect = playwrightExpect.configure({ timeout: 20_000 });

export type Device = "calculator" | "telefon";

export interface WindowOptions {
  device?: Device;
  dark?: boolean;
}

export interface GotoOptions {
  /** Codul HTTP așteptat (implicit 200). */
  status?: number;
  /** Lasă bannerul de cookie-uri pe ecran (implicit se închide cu «Refuz»). */
  keepBanner?: boolean;
}

/** Datele rulării, adunate de probe și folosite de cele de după. */
export interface RunData {
  /** Eticheta acestei rulări, în numele a tot ce creează proba. */
  tag: string;
  category: string | null;
  product: {
    title: string;
    sku: string;
    id: string;
    slug: string;
    /** Prețul public curent, în bani. */
    price: number;
  } | null;
  /** Comenzile plasate, după metoda de plată. */
  orders: Partial<Record<"ramburs" | "transfer" | "cupon", string>>;
  coupon: string | null;
  page: string | null;
  /** Ce s-a citit la finalizare, pentru constatări: ofertele de livrare și textul paginii de confirmare. */
  offers?: string[];
  /** La finalizare a apărut «Livrarea nu e disponibilă momentan». */
  deliveryUnavailable?: boolean;
  confirmation?: string;
}

const VIEWPORTS: Record<Device, { width: number; height: number }> = {
  calculator: { width: 1280, height: 900 },
  telefon: { width: 390, height: 844 },
};

/** Ce primește o probă. */
export class Session {
  private readonly pages: Page[] = [];
  private readonly contexts: BrowserContext[] = [];
  readonly problems: string[] = [];
  screenshot: string | null = null;

  constructor(
    private readonly browser: Browser,
    readonly base: URL,
    readonly config: ProbeConfig,
    readonly data: RunData,
    private readonly downloadDir: string,
    private readonly auth: { state: Awaited<ReturnType<BrowserContext["storageState"]>> | null },
  ) {}

  /** Adresa completă a unei căi din magazin. */
  url(target: string): string {
    return new URL(target, this.base).toString();
  }

  /** GET fără browser și fără cookie-uri; redirecționările nu se urmează. */
  fetch(target: string): Promise<HttpReply> {
    return httpGet(new URL(target, this.base), this.config.ignoreTls);
  }

  private async context(options: WindowOptions, signedIn: boolean): Promise<BrowserContext> {
    const device = options.device ?? "calculator";
    const context = await this.browser.newContext({
      viewport: VIEWPORTS[device],
      isMobile: device === "telefon",
      hasTouch: device === "telefon",
      locale: "ro-RO",
      colorScheme: options.dark ? "dark" : "light",
      ignoreHTTPSErrors: this.config.ignoreTls,
      acceptDownloads: true,
      ...(signedIn && this.auth.state ? { storageState: this.auth.state } : {}),
    });
    context.setDefaultTimeout(20_000);
    context.setDefaultNavigationTimeout(45_000);
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (isForeignWrite(request.method(), request.url(), this.base.origin)) {
        this.problem(
          `Magazinul a încercat să trimită date în alt loc (oprit): ${request.method()} ${new URL(request.url()).origin}`,
        );
        await route.abort();
        return;
      }
      await route.continue();
    });
    this.contexts.push(context);
    return context;
  }

  private watch(page: Page): Page {
    this.pages.push(page);
    const where = () => {
      try {
        return new URL(page.url()).pathname;
      } catch {
        return "?";
      }
    };
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      // răspunsurile greșite se urmăresc separat, cu adresa lor
      if (text.startsWith("Failed to load resource")) return;
      this.problem(`Eroare în consolă pe ${where()}: ${text.slice(0, 300)}`);
    });
    page.on("pageerror", (error) => {
      this.problem(`Eroare de program pe ${where()}: ${error.message.slice(0, 300)}`);
    });
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.origin !== this.base.origin) return;
      const type = response.request().resourceType();
      const asset = ["script", "stylesheet", "image", "font"].includes(type);
      if (response.status() >= 500 || (asset && response.status() >= 400))
        this.problem(`Răspuns ${response.status()} la ${url.pathname} (pe pagina ${where()})`);
    });
    // «Pleci de pe pagină?» (formular cu modificări nesalvate, al probei): da; orice alt dialog: «Renunță»
    page.on("dialog", (dialog) => {
      const answer = dialog.type() === "beforeunload" ? dialog.accept() : dialog.dismiss();
      void answer.catch(() => {});
    });
    return page;
  }

  /** Fereastră de vizitator, fără nimic salvat (coș gol, neautentificat). */
  async visitor(options: WindowOptions = {}): Promise<Page> {
    return this.watch(await (await this.context(options, false)).newPage());
  }

  /** Fereastră conectată cu contul de probă. */
  async admin(options: WindowOptions = {}): Promise<Page> {
    return this.watch(await (await this.context(options, true)).newPage());
  }

  async goto(page: Page, target: string, options: GotoOptions = {}): Promise<void> {
    const response = await page.goto(this.url(target), { waitUntil: "load" });
    const wanted = options.status ?? 200;
    const got = response?.status() ?? 0;
    if (got !== wanted) throw new Error(`${target}: am primit ${got}, așteptam ${wanted}`);
    if (!options.keepBanner) await dismissBanner(page);
  }

  problem(text: string): void {
    // aceeași problemă pe mai multe pagini se spune o dată; lista nu crește la nesfârșit
    if (this.problems.length < 30 && !this.problems.includes(text)) this.problems.push(text);
  }

  /** Verificare care nu oprește proba: dacă pică, se notează și se merge mai departe. */
  async check(label: string, verify: () => Promise<void>): Promise<boolean> {
    try {
      await verify();
      return true;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.problem(`${label}: ${text.split("\n").slice(0, 3).join(" ").slice(0, 300)}`);
      await this.capture();
      return false;
    }
  }

  /** Captură a ultimei ferestre, cu câmpurile de conectare și adresele acoperite. Doar prima se păstrează. */
  async capture(): Promise<void> {
    const page = this.pages.at(-1);
    if (this.screenshot !== null || !page || page.isClosed()) return;
    try {
      const buffer = await page.screenshot({
        type: "jpeg",
        quality: 55,
        mask: [
          page.locator("input[type=password], input[type=email]"),
          page.getByText(this.config.accountEmail),
          page.getByText(this.config.probeEmail),
        ],
        timeout: 10_000,
      });
      this.screenshot = buffer.toString("base64");
    } catch {
      // fereastra s-a închis sau navighează: raportul rămâne fără captură
    }
  }

  /** Apasă ceva care descarcă un fișier și întoarce conținutul lui; fișierul rămâne în folderul raportului. */
  async download(page: Page, action: () => Promise<void>): Promise<Buffer> {
    const [download] = await Promise.all([page.waitForEvent("download"), action()]);
    mkdirSync(this.downloadDir, { recursive: true });
    const file = path.join(this.downloadDir, path.basename(download.suggestedFilename()));
    await download.saveAs(file);
    return readFileSync(file);
  }

  async close(): Promise<void> {
    await Promise.all(this.contexts.map((context) => context.close().catch(() => {})));
  }
}

export async function dismissBanner(page: Page): Promise<void> {
  const banner = page.locator("[data-consent-banner]");
  // bannerul apare după ce pagina devine interactivă; dacă nu e (deja ales, admin), nu îl așteptăm
  const shown = await banner
    .waitFor({ state: "visible", timeout: 1500 })
    .then(() => true)
    .catch(() => false);
  if (!shown) return;
  await banner.getByRole("button", { name: "Refuz", exact: true }).click();
  await expect(banner).toBeHidden();
}

const labelOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const input = element as HTMLInputElement;
    return [element.getAttribute("aria-label") ?? "", input.value ?? "", element.textContent ?? ""]
      .join(" ")
      .slice(0, 200);
  });

/** Singurul mod în care probele apasă ceva: refuză butoanele care șterg, golesc sau restaurează. */
export async function click(locator: Locator): Promise<void> {
  assertSafeClick(await labelOf(locator));
  await locator.click();
}

export async function doubleClick(locator: Locator): Promise<void> {
  assertSafeClick(await labelOf(locator));
  await locator.dblclick();
}

/** Alegerea dintr-o listă cu căutare (județ, localitate). */
export async function pickOption(input: Locator, value: string): Promise<void> {
  await click(input);
  await input.fill(value);
  await click(input.page().getByRole("option", { name: value, exact: true }));
}

/** Pagina nu se derulează lateral. */
export async function expectNoSideScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra, "pagina se derulează lateral (pixeli în plus)").toBeLessThanOrEqual(1);
}

export interface HostOptions {
  browser: Browser;
  base: URL;
  config: ProbeConfig;
  data: RunData;
  downloadDir: string;
}

export class BrowserHost implements ProbeHost<Session> {
  private readonly auth: {
    state: Awaited<ReturnType<BrowserContext["storageState"]>> | null;
  } = { state: null };

  constructor(private readonly options: HostOptions) {}

  session(): Session {
    const { browser, base, config, data, downloadDir } = this.options;
    return new Session(browser, base, config, data, downloadDir, this.auth);
  }

  /** Păstrează autentificarea contului de probă (o singură conectare pe rulare). */
  async remember(page: Page): Promise<void> {
    this.auth.state = await page.context().storageState();
  }

  async open(): Promise<OpenProbe<Session>> {
    const session = this.session();
    return {
      context: session,
      finish: async (failed) => {
        if (failed || session.problems.length > 0) await session.capture();
        await session.close();
        return {
          problems: session.problems,
          screenshot: failed || session.problems.length > 0 ? session.screenshot : null,
        };
      },
    };
  }
}
