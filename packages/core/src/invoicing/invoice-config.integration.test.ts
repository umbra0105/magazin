import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { TEST_APP_KEY } from "../test-utils/payment-fixtures";
import { InvoicingConfigService } from "./invoice-config";
import { readInvoicingSettings } from "./invoice-settings";

/**
 * Configurarea furnizorilor de facturare: garda «testat cu cont real», revenirea în test la schimbarea cheilor, cheile criptate și
 * niciodată întoarse, furnizorul DEMO doar cu garda. Tot cu răspunsuri SIMULATE (niciun cont real, niciun document emis).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const hex = (n: number) => randomBytes(n).toString("hex");
const NOW = new Date("2030-06-15T12:00:00.000Z");
const oblio = () => ({
  email: "cont@exemplu.invalid",
  apiKey: hex(16),
  cif: "RO12345678",
  invoiceSeries: "FCT",
  proformaSeries: "PRF",
  taxName: "Normala",
});

const seriesOk = async (url: string): Promise<Response> =>
  new Response(
    JSON.stringify(
      url.endsWith("/authorize/token")
        ? { access_token: "jeton", expires_in: "3600", token_type: "Bearer" }
        : {
            status: 200,
            statusMessage: "Success",
            data: [
              { type: "Factura", name: "FCT" },
              { type: "Proforma", name: "PRF" },
            ],
          },
    ),
    { status: 200 },
  );
const refused = async (): Promise<Response> => new Response("{}", { status: 401 });

async function withConfig<T>(
  fn: (config: InvoicingConfigService, tx: TestTx) => Promise<T>,
  options: { env?: Record<string, string>; reachable?: boolean; selected?: string } = {},
): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    if (options.selected !== undefined) {
      await tx.setting.upsert({
        where: { key: "invoicing.provider" },
        create: { key: "invoicing.provider", group: "invoicing", value: options.selected },
        update: { value: options.selected },
      });
    }
    const config = new InvoicingConfigService({
      db: tx as unknown as PrismaClient,
      appKey: TEST_APP_KEY,
      env: options.env ?? {},
      now: () => NOW,
      fetch: options.reachable === false ? refused : seriesOk,
    });
    return fn(config, tx);
  });
}

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "nicio eroare";
  } catch (error) {
    return (error as { code?: string }).code ?? "fără cod";
  }
};

describe("credențialele furnizorilor de facturare", () => {
  it("se salvează criptat; starea publică spune doar «salvat» pentru secrete și arată valorile ne-secrete", async () => {
    await withConfig(async (config, tx) => {
      const creds = oblio();
      await config.save("oblio", { credentials: creds });
      const state = await config.state("oblio");
      expect(state.saved["apiKey"]).toBe(true);
      expect(JSON.stringify(state)).not.toContain(creds.apiKey);
      expect(state.values["invoiceSeries"]).toBe("FCT");
      expect(state.values).not.toHaveProperty("apiKey");
      const stored = await tx.integration.findFirstOrThrow({
        where: { type: "invoicing", provider: "oblio" },
      });
      expect(stored.credentials).toMatch(/^v1:/);
      expect(stored.credentials).not.toContain(creds.apiKey);
    });
  });

  it("câmpurile goale păstrează valoarea salvată; se întorc numele câmpurilor schimbate, nu valorile", async () => {
    await withConfig(async (config) => {
      await config.save("oblio", { credentials: oblio() });
      const result = await config.save("oblio", { credentials: { email: "", apiKey: hex(16) } });
      expect(result.changedFields).toEqual(["apiKey"]);
    });
  });

  it("email invalid și valori prea lungi: refuzate", async () => {
    await withConfig(async (config) => {
      expect(await codeOf(config.save("oblio", { credentials: { email: "nu-e-email" } }))).toBe(
        "INVOICING_CREDENTIALS_INVALID",
      );
      expect(
        await codeOf(config.save("oblio", { credentials: { invoiceSeries: "x".repeat(400) } })),
      ).toBe("INVOICING_CREDENTIALS_INVALID");
    });
  });
});

describe("garda LIVE: «testat cu un cont real»", () => {
  it("LIVE e refuzat fără confirmare explicită, apoi fără marca de verificare", async () => {
    await withConfig(async (config) => {
      await config.save("oblio", { credentials: oblio() });
      expect(await codeOf(config.save("oblio", { mode: "live" }))).toBe(
        "INVOICING_LIVE_CONFIRMATION_REQUIRED",
      );
      expect(await codeOf(config.save("oblio", { mode: "live", confirmLive: true }))).toBe(
        "INVOICING_LIVE_NOT_VERIFIED",
      );
      expect((await config.state("oblio")).mode).toBe("test");
    });
  });

  it("după testul cu cont real LIVE se permite; schimbarea cheilor șterge marca și readuce modul în test", async () => {
    await withConfig(async (config) => {
      await config.save("oblio", { credentials: oblio() });
      expect((await config.confirmVerifiedInSandbox("oblio")).ok).toBe(true);
      await config.save("oblio", { mode: "live", confirmLive: true });
      expect((await config.state("oblio")).mode).toBe("live");
      const changed = await config.save("oblio", { credentials: { apiKey: hex(16) } });
      expect(changed).toMatchObject({
        revertedToTest: true,
        verifiedCleared: true,
        modeAfter: "test",
      });
      expect((await config.state("oblio")).verifiedInSandboxAt).toBeNull();
    });
  });

  it("marca nu se pune dacă testul de conexiune eșuează", async () => {
    await withConfig(
      async (config) => {
        await config.save("oblio", { credentials: oblio() });
        const out = await config.confirmVerifiedInSandbox("oblio");
        expect(out.ok).toBe(false);
        expect((await config.state("oblio")).verifiedInSandboxAt).toBeNull();
      },
      { reachable: false },
    );
  });

  it("un furnizor în LIVE neverificat nu se construiește (nici dacă ar ajunge așa în bază)", async () => {
    await withConfig(async (config, tx) => {
      await config.save("oblio", { credentials: oblio(), isActive: true });
      await config.confirmVerifiedInSandbox("oblio");
      await config.save("oblio", { mode: "live", confirmLive: true });
      await tx.integration.updateMany({
        where: { type: "invoicing", provider: "oblio" },
        data: { verifiedInSandboxAt: null },
      });
      expect(await config.provider("oblio")).toBeNull();
    });
  });
});

describe("ce furnizor se folosește", () => {
  it("doar cel ales, activ și complet configurat", async () => {
    await withConfig(
      async (config) => {
        expect(await config.active()).toBeNull(); // nesalvat
        await config.save("oblio", { credentials: oblio() });
        expect(await config.active()).toBeNull(); // inactiv
        await config.save("oblio", { isActive: true });
        expect(await config.active()).toBe("oblio");
      },
      { selected: "oblio" },
    );
  });

  it("alegerea e în setări: fără alegere nu se folosește nimic", async () => {
    await withConfig(async (config) => {
      await config.save("oblio", { credentials: oblio(), isActive: true });
      expect(await config.active()).toBeNull();
    });
  });

  it("nu se poate activa un furnizor cu date lipsă", async () => {
    await withConfig(async (config) => {
      expect(await codeOf(config.save("oblio", { isActive: true }))).toBe(
        "INVOICING_NOT_CONFIGURED",
      );
    });
  });
});

describe("o alegere veche «smartbill»", () => {
  it("nu strică nimic: nu se folosește niciun furnizor, iar setările și ecranul se citesc", async () => {
    await withConfig(
      async (config, tx) => {
        await config.save("oblio", { credentials: oblio(), isActive: true });
        expect(await config.active()).toBeNull();
        expect((await readInvoicingSettings(tx)).provider).toBe("");
        expect((await config.list()).map((state) => state.selected)).toEqual([false]);
      },
      { selected: "smartbill" },
    );
  });
});

describe("gestiunea de descărcare Oblio", () => {
  it("se citește din setare; fără ea sau cu o valoare stricată nu există descărcare", async () => {
    await withConfig(async (config, tx) => {
      const key = "inventory.oblioDischargeManagement";
      const readKey = "inventory.oblioReadManagements";
      await tx.setting.deleteMany({ where: { key: { in: [key, readKey] } } });
      expect(await config.dischargeManagement()).toBeNull();
      const chosen = { workStation: "Sediu", management: "Magazin" };
      await tx.setting.create({ data: { key: readKey, group: "inventory", value: [chosen] } });
      await tx.setting.create({ data: { key, group: "inventory", value: [chosen] } });
      expect(await config.dischargeManagement()).toEqual(chosen);
      await tx.setting.update({ where: { key }, data: { value: "Magazin" } });
      expect(await config.dischargeManagement()).toBeNull();
    });
  });

  it("o gestiune din care nu se citește stocul nu se descarcă (bucata ar fi vândută de două ori)", async () => {
    await withConfig(async (config, tx) => {
      const key = "inventory.oblioDischargeManagement";
      const readKey = "inventory.oblioReadManagements";
      await tx.setting.deleteMany({ where: { key: { in: [key, readKey] } } });
      const value = [{ workStation: "Sediu", management: "Magazin" }];
      await tx.setting.create({ data: { key, group: "inventory", value } });
      expect(await config.dischargeManagement()).toBeNull();
      await tx.setting.create({
        data: {
          key: readKey,
          group: "inventory",
          value: [{ workStation: "Alt punct", management: "Magazin" }],
        },
      });
      expect(await config.dischargeManagement()).toBeNull();
    });
  });
});

describe("furnizorul DEMO", () => {
  it("există doar dacă garda o permite", async () => {
    await withConfig(async (config) => {
      expect(await codeOf(config.state("demo"))).toBe("INVOICING_DEMO_FORBIDDEN");
      expect(config.visibleCodes()).toEqual(["oblio"]);
      expect(await config.provider("demo")).toBeNull();
    });
    await withConfig(
      async (config) => {
        expect(config.visibleCodes()).toEqual(["oblio", "demo"]);
        await config.save("demo", { isActive: true });
        const provider = await config.provider("demo");
        expect(provider?.simulated).toBe(true);
      },
      { env: { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" }, selected: "demo" },
    );
  });
});
