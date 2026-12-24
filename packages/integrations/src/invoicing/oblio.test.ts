import { beforeEach, describe, expect, it } from "vitest";
import {
  IntegrationError,
  isSafeToRetryInvoiceError,
  type InvoiceDocLine,
  type InvoiceRequest,
} from "@ecom/shared";
import { clearOblioTokens, OBLIO_BASE_URL } from "./oblio-client";
import { createMemoryOblioLimiter } from "./oblio-limiter";
import { buildOblioBody, OblioProvider, type OblioCredentials, type OblioOptions } from "./oblio";

/**
 * Teste de CONTRACT pe răspunsuri SIMULATE, scrise după documentația publică Oblio (https://www.oblio.eu/api, citită la
 * 2026-12-23; `docs/OBLIO-API.md`). Nu dovedesc nimic despre API-ul real: nu există cont Oblio. Niciun test nu contactează Oblio.
 */
const CREDS: OblioCredentials = {
  email: "cont@exemplu.invalid",
  apiKey: "cheie-de-test-falsa-0001",
  cif: "RO12345678",
  invoiceSeries: "FCT",
  proformaSeries: "PRF",
  taxName: "Normala",
};

const LINK = "https://www.oblio.eu/utils/show_file/?ic=1&id=261751&it=hash-de-test";

const product = (over: Partial<InvoiceDocLine> = {}): InvoiceDocLine => ({
  kind: "product",
  name: "Mozaic piscină",
  code: "MZ-1",
  unitName: "mp",
  quantityTicks: 60_900n,
  unitPriceMinor: 12_345,
  lineTotalMinor: 75_181,
  taxMinor: 13_048,
  taxRateBps: 2100,
  dischargeStock: true,
  ...over,
});

const shipping: InvoiceDocLine = {
  kind: "shipping",
  name: "Transport",
  code: null,
  unitName: "buc",
  quantityTicks: 10_000n,
  unitPriceMinor: 3_500,
  lineTotalMinor: 3_500,
  taxMinor: 607,
  taxRateBps: 2100,
  dischargeStock: false,
};

const request = (over: Partial<InvoiceRequest> = {}): InvoiceRequest => ({
  orderNumber: "WEB-000123",
  client: {
    name: "Ion Popescu",
    vatCode: null,
    isTaxPayer: false,
    regCom: null,
    address: "Strada Exemplu 7",
    city: "Alba Iulia",
    county: "Alba",
    country: "Romania",
    email: "ion@exemplu.invalid",
    phone: "0722000000",
  },
  lines: [product(), shipping],
  currency: "RON",
  issueDate: new Date("2026-11-22T10:00:00Z"),
  useStock: true,
  payment: null,
  fromProforma: null,
  sendEmail: false,
  idempotencyKey: "doc-1",
  ...over,
});

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

type Reply = { status?: number; body: unknown } | { raw: Uint8Array | string; status?: number };

const ok = (data: unknown): Reply => ({ body: { status: 200, statusMessage: "Success", data } });
const issued = ok({ seriesName: "FCT", number: "0053", link: LINK });
const listed = (total: string): Reply => ok([{ seriesName: "FCT", number: "0053", total }]);

function fake(replies: (call: Call, index: number) => Reply) {
  const calls: Call[] = [];
  let tokens = 0;
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const call: Call = {
      method: init.method ?? "GET",
      url,
      headers: (init.headers ?? {}) as Record<string, string>,
      body: typeof init.body === "string" ? init.body : "",
    };
    if (url === `${OBLIO_BASE_URL}/authorize/token`) {
      tokens += 1;
      calls.push(call);
      return new Response(
        JSON.stringify({
          access_token: `jeton-${tokens}`,
          expires_in: "3600",
          token_type: "Bearer",
        }),
        { status: 200 },
      );
    }
    calls.push(call);
    const reply = replies(
      call,
      calls.filter((c) => !c.url.endsWith("/authorize/token")).length - 1,
    );
    if ("raw" in reply)
      return new Response(reply.raw as ConstructorParameters<typeof Response>[0], {
        status: reply.status ?? 200,
      });
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  };
  return {
    fetch,
    calls,
    api: () => calls.filter((c) => !c.url.endsWith("/authorize/token")),
    tokenCalls: () => tokens,
  };
}

const build = (
  f: ReturnType<typeof fake>,
  over: Partial<OblioOptions> & { credentials?: OblioCredentials } = {},
) =>
  new OblioProvider({
    credentials: CREDS,
    fetch: f.fetch,
    limiter: createMemoryOblioLimiter(),
    stock: { workStation: "Sediu", management: "Magazin" },
    ...over,
  });

const json = (call: Call): Record<string, unknown> =>
  JSON.parse(call.body) as Record<string, unknown>;

const issueCall = (f: ReturnType<typeof fake>, path = "/docs/invoice"): Call => {
  const found = f.api().find((c) => c.method === "POST" && c.url === `${OBLIO_BASE_URL}${path}`);
  if (!found) throw new Error(`nicio emitere pe ${path}`);
  return found;
};

const failure = async (run: Promise<unknown>): Promise<IntegrationError> => {
  try {
    await run;
  } catch (error) {
    if (error instanceof IntegrationError) return error;
    throw error;
  }
  throw new Error("trebuia să eșueze");
};

beforeEach(() => clearOblioTokens());

describe("autentificare", () => {
  it("cere tokenul cu formular, îl folosește ca Bearer și îl refolosește cât e valabil", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    const provider = build(f);
    await provider.issueInvoice(request());
    await provider.issueInvoice(request({ idempotencyKey: "doc-2" }));
    expect(f.tokenCalls()).toBe(1);
    const token = f.calls[0]!;
    expect(token.method).toBe("POST");
    expect(token.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(new URLSearchParams(token.body).get("client_id")).toBe(CREDS.email);
    expect(new URLSearchParams(token.body).get("client_secret")).toBe(CREDS.apiKey);
    expect(f.api().every((c) => c.headers["Authorization"] === "Bearer jeton-1")).toBe(true);
  });

  it("după expirare cere altul", async () => {
    let clock = 0;
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    const provider = build(f, { now: () => new Date(clock) });
    await provider.issueInvoice(request());
    clock = 3_600_000;
    await provider.issueInvoice(request({ idempotencyKey: "doc-2" }));
    expect(f.tokenCalls()).toBe(2);
  });

  it("un token respins (401) se reînnoiește o singură dată, apoi e refuz de autentificare", async () => {
    const f = fake((call) =>
      call.url.includes("/nomenclature/")
        ? ok([
            { type: "Factura", name: "FCT" },
            { type: "Proforma", name: "PRF" },
          ])
        : { status: 401, body: { status: 401, statusMessage: "expired" } },
    );
    const provider = build(f);
    await provider.testConnection();
    const error = await failure(provider.issueInvoice(request()));
    expect(error.code).toBe("INVOICE_AUTH_FAILED");
    expect(isSafeToRetryInvoiceError(error.code)).toBe(true);
    expect(f.tokenCalls()).toBe(2);
    expect(f.api().filter((c) => c.method === "POST")).toHaveLength(2);
  });

  it("nicio eroare nu conține cheia, tokenul sau emailul contului", async () => {
    const f = fake(() => ({
      status: 400,
      body: {
        status: 400,
        statusMessage: `Eroare pentru ${CREDS.email} ${CREDS.apiKey} jeton-1`,
      },
    }));
    const error = await failure(build(f).issueInvoice(request()));
    for (const secret of [CREDS.email, CREDS.apiKey, "jeton-1"]) {
      expect(error.message).not.toContain(secret);
    }
  });
});

describe("limitele de apeluri", () => {
  it("documentele au 30 la 100 s, restul 30 la 10 s, separat pe fiecare cont", async () => {
    let clock = 0;
    const limiter = createMemoryOblioLimiter(() => clock);
    for (let i = 0; i < 30; i += 1) expect(await limiter.take("a", "documents")).toBe(0);
    expect(await limiter.take("a", "documents")).toBe(100_000);
    expect(await limiter.take("a", "other")).toBe(0);
    expect(await limiter.take("b", "documents")).toBe(0);
    for (let i = 0; i < 29; i += 1) expect(await limiter.take("a", "other")).toBe(0);
    expect(await limiter.take("a", "other")).toBe(10_000);
    clock = 10_000;
    expect(await limiter.take("a", "other")).toBe(0);
    expect(await limiter.take("a", "documents")).toBe(90_000);
    clock = 100_000;
    expect(await limiter.take("a", "documents")).toBe(0);
  });

  it("o așteptare scurtă se respectă; una lungă e «prea multe cereri», fără niciun apel trimis", async () => {
    const waits: number[] = [];
    const answers = [500, 0, 0];
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    const provider = build(f, {
      limiter: { take: async () => answers.shift() ?? 0 },
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    await provider.issueInvoice(request());
    expect(waits).toEqual([500]);

    clearOblioTokens();
    const g = fake(() => issued);
    const blocked = build(g, {
      limiter: { take: async (_account, bucket) => (bucket === "documents" ? 60_000 : 0) },
    });
    const error = await failure(blocked.issueInvoice(request()));
    expect(error.code).toBe("INVOICE_RATE_LIMITED");
    expect(isSafeToRetryInvoiceError(error.code)).toBe(true);
    expect(g.api()).toHaveLength(0);
  });
});

describe("factură", () => {
  it("trimite clientul fără salvare în nomenclator, liniile cu TVA inclus și cheia de idempotență, fără e-Factura", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    const doc = await build(f).issueInvoice(request({ useStock: false }));
    const body = json(issueCall(f));
    expect(body["cif"]).toBe(CREDS.cif);
    expect(body["seriesName"]).toBe("FCT");
    expect(body["issueDate"]).toBe("2026-11-22");
    expect(body["idempotencyKey"]).toBe("doc-1");
    expect(body["orderNumber"]).toBe("WEB-000123");
    expect(body["precision"]).toBe(2);
    expect(body["useStock"]).toBe(0);
    expect(body["sendEmail"]).toBe(0);
    expect(body).not.toHaveProperty("spvExtern");
    expect(body).not.toHaveProperty("collect");
    expect(body["client"]).toMatchObject({
      name: "Ion Popescu",
      cif: "",
      vatPayer: 0,
      save: 0,
      autocomplete: 0,
    });
    expect(body["products"]).toEqual([
      {
        name: "Mozaic piscină",
        code: "MZ-1",
        measuringUnit: "mp",
        quantity: 6.09,
        price: 123.45,
        vatName: "Normala",
        vatPercentage: 21,
        vatIncluded: 1,
        productType: "Marfa",
        save: 0,
      },
      {
        name: "Transport",
        measuringUnit: "buc",
        quantity: 1,
        price: 35,
        vatName: "Normala",
        vatPercentage: 21,
        vatIncluded: 1,
        productType: "Serviciu",
        save: 0,
      },
    ]);
    expect(doc).toMatchObject({
      series: "FCT",
      number: "0053",
      providerRef: "261751",
      viewUrl: LINK,
      simulated: false,
      efacturaStatus: "unknown",
      stockDischarged: false,
      totalMinor: 78_681,
      taxMinor: null,
    });
    expect(f.api().some((c) => c.url.includes("einvoice"))).toBe(false);
  });

  it("cu gestiune și toate liniile de marfă descărcabile cere useStock și pune gestiunea doar pe marfă", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.8100") : issued));
    const doc = await build(f).issueInvoice(request());
    const body = json(issueCall(f));
    expect(body["useStock"]).toBe(1);
    expect(body["workStation"]).toBe("Sediu");
    const lines = body["products"] as Record<string, unknown>[];
    expect(lines[0]!["management"]).toBe("Magazin");
    expect(lines[1]).not.toHaveProperty("management");
    expect(doc.stockDischarged).toBe(true);
    expect(doc.totalMinor).toBe(78_681);
  });

  it.each([
    ["fără gestiune aleasă", { stock: null }, request()],
    [
      "cu o linie de marfă care nu se descarcă",
      {},
      request({ lines: [product(), product({ code: "X", dischargeStock: false })] }),
    ],
    ["când serviciul nu o cere", {}, request({ useStock: false })],
  ] as const)("fără descărcare %s", async (_name, over, req) => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("1.00") : issued));
    const doc = await build(f, over).issueInvoice(req);
    const body = json(issueCall(f));
    expect(body["useStock"]).toBe(0);
    for (const line of body["products"] as Record<string, unknown>[]) {
      expect(line).not.toHaveProperty("management");
    }
    expect(doc.stockDischarged).toBe(false);
  });

  it.each([
    ["Card online", "Card"],
    ["Ordin plata", "Ordin de plata"],
    ["Ramburs", "Ramburs"],
  ] as const)("încasarea «%s» pleacă drept «%s», cu suma exactă", async (type, expected) => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    await build(f).issueInvoice(request({ payment: { type, valueMinor: 78_681 } }));
    expect(json(issueCall(f))["collect"]).toEqual({
      type: expected,
      documentNumber: "WEB-000123",
      value: 786.81,
      issueDate: "2026-11-22",
    });
  });

  it("dintr-o proformă trimite doar referința: liniile și clientul vin din proformă", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("786.81") : issued));
    await build(f).issueInvoice(request({ fromProforma: { series: "PRF", number: "0008" } }));
    const body = json(issueCall(f));
    expect(body["referenceDocument"]).toEqual({
      type: "Proforma",
      seriesName: "PRF",
      number: "0008",
    });
    expect(body).not.toHaveProperty("products");
    expect(body).not.toHaveProperty("client");
    expect(body["useStock"]).toBe(1);
  });

  it("un total care nu se poate citi rămâne necunoscut, nu inventat", async () => {
    const f = fake((call) =>
      call.url.includes("/invoice/list") ? { status: 500, raw: "eroare" } : issued,
    );
    expect((await build(f).issueInvoice(request())).totalMinor).toBeNull();
  });

  it.each(["786.8151", "abc", ""])("totalul «%s» nu se citește", async (total) => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed(total) : issued));
    expect((await build(f).issueInvoice(request())).totalMinor).toBeNull();
  });
});

describe("proformă", () => {
  it("nu are încasare, descărcare sau total; marfa descărcabilă își ține gestiunea", async () => {
    const f = fake(() => ok({ seriesName: "PRF", number: "0008", link: LINK }));
    const doc = await build(f).issueProforma(request());
    const body = json(issueCall(f, "/docs/proforma"));
    expect(body["seriesName"]).toBe("PRF");
    expect(body).not.toHaveProperty("useStock");
    expect(body).not.toHaveProperty("collect");
    expect((body["products"] as Record<string, unknown>[])[0]!["management"]).toBe("Magazin");
    expect(doc).toMatchObject({ efacturaStatus: "not_applicable", totalMinor: null });
    expect(f.api()).toHaveLength(1);
  });

  it("se anulează cu formular pe serie și număr", async () => {
    const f = fake(() => ok({ documentType: "Proforma" }));
    await build(f).cancelProforma({ series: "PRF", number: "0008" });
    const call = f.api()[0]!;
    expect(call.method).toBe("PUT");
    expect(call.url).toBe(`${OBLIO_BASE_URL}/docs/proforma/cancel`);
    expect(Object.fromEntries(new URLSearchParams(call.body))).toEqual({
      cif: CREDS.cif,
      seriesName: "PRF",
      number: "0008",
    });
  });
});

describe("storno", () => {
  it.each([
    [true, 1],
    [false, 0],
  ] as const)(
    "total: doar referința la factură, fără «refund»; marfa revine pe stoc doar când se spune (%s)",
    async (restock, useStock) => {
      const f = fake(() => ok({ seriesName: "FCT", number: "0054", link: LINK }));
      const doc = await build(f).reverseInvoice(
        { series: "FCT", number: "0053" },
        new Date("2026-11-23T10:00:00Z"),
        { invoiceTotalMinor: 78_681, alreadyReversedMinor: 0, idempotencyKey: "st-1", restock },
      );
      const body = json(issueCall(f));
      expect(body["referenceDocument"]).toEqual({
        type: "Factura",
        seriesName: "FCT",
        number: "0053",
      });
      expect(body["useStock"]).toBe(useStock);
      expect(body["idempotencyKey"]).toBe("st-1");
      expect(body).not.toHaveProperty("products");
      expect(body).not.toHaveProperty("spvExtern");
      expect(doc.stockDischarged).toBe(restock);
    },
  );

  it("parțial: referința la factură, cantități negative, fără client, gestiune sau descărcare", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("-35.00") : issued));
    await build(f).issueInvoice(
      request({
        lines: [{ ...shipping, quantityTicks: -10_000n, lineTotalMinor: -3_500, taxMinor: -607 }],
        useStock: false,
        reversalOf: { series: "FCT", number: "0001" },
        idempotencyKey: "st-2",
      }),
    );
    const body = json(issueCall(f));
    expect(body["referenceDocument"]).toEqual({
      type: "Factura",
      seriesName: "FCT",
      number: "0001",
    });
    expect(body).not.toHaveProperty("client");
    expect(body["useStock"]).toBe(0);
    expect((body["products"] as Record<string, unknown>[])[0]).toMatchObject({
      quantity: -1,
      price: 35,
      productType: "Serviciu",
    });
  });
});

describe("storno de rest care repune marfa (mini-faza oblio)", () => {
  it("cere useStock, punctul de lucru și gestiunea pe marfă; rândul de bani rămâne fără gestiune", async () => {
    const f = fake((call) => (call.url.includes("/invoice/list") ? listed("-150.00") : issued));
    await build(f).issueInvoice(
      request({
        lines: [
          {
            ...shipping,
            kind: "product",
            name: "Pompă",
            code: "A",
            quantityTicks: -20_000n,
            unitPriceMinor: 10_000,
            lineTotalMinor: -20_000,
            taxMinor: -3_471,
            dischargeStock: true,
          },
          {
            ...shipping,
            kind: "refund_offset",
            name: "Deja rambursat",
            quantityTicks: 10_000n,
            unitPriceMinor: 5_000,
            lineTotalMinor: 5_000,
            taxMinor: 868,
          },
        ],
        useStock: true,
        reversalOf: { series: "FCT", number: "0001" },
        idempotencyKey: "st-3",
      }),
    );
    const body = json(issueCall(f));
    expect(body["useStock"]).toBe(1);
    expect(body["workStation"]).toBe("Sediu");
    const lines = body["products"] as Record<string, unknown>[];
    expect(lines[0]).toMatchObject({ quantity: -2, management: "Magazin" });
    expect(lines[1]).toMatchObject({ quantity: 1, price: 50, productType: "Serviciu" });
    expect(lines[1]).not.toHaveProperty("management");
  });
});

describe("refuzuri", () => {
  const refuse = (statusMessage: string, status = 400) =>
    fake(() => ({ status, body: { status, statusMessage } }));

  it("un refuz Oblio arată motivul lui, fără datele clientului", async () => {
    const req = request();
    const f = refuse(
      `Seria nu exista pentru Ion Popescu, ion@exemplu.invalid, 0722000000, Strada Exemplu 7`,
    );
    const error = await failure(build(f).issueInvoice(req));
    expect(error.code).toBe("INVOICE_REJECTED");
    expect(error.message).toContain("Seria nu exista");
    for (const value of ["Popescu", "ion@exemplu.invalid", "0722000000", "Exemplu 7"]) {
      expect(error.message).not.toContain(value);
    }
    expect(isSafeToRetryInvoiceError(error.code)).toBe(true);
  });

  it.each([
    [429, "Too many requests"],
    [400, "Limita de cereri a fost depasita"],
  ] as const)("limita depășită (%i) e «prea multe cereri»", async (status, message) => {
    const error = await failure(build(refuse(message, status)).issueInvoice(request()));
    expect(error.code).toBe("INVOICE_RATE_LIMITED");
  });

  it.each([
    ["o pagină de eroare", { status: 500, raw: "<html>eroare</html>" }],
    ["un succes fără serie și număr", ok({ link: LINK })],
    ["un 200 care nu e JSON", { raw: "ok" }],
  ] as const)("%s are rezultat nesigur", async (_name, reply) => {
    const error = await failure(build(fake(() => reply as Reply)).issueInvoice(request()));
    expect(error.code).toBe("INVOICE_BAD_RESPONSE");
    expect(isSafeToRetryInvoiceError(error.code)).toBe(false);
  });

  it("fără date complete nu se contactează nimic", async () => {
    const f = fake(() => issued);
    const provider = build(f, { credentials: { ...CREDS, invoiceSeries: "" } });
    const error = await failure(provider.issueInvoice(request()));
    expect(error.code).toBe("INVOICE_NOT_CONFIGURED");
    expect(f.calls).toHaveLength(0);
  });
});

describe("PDF", () => {
  const view = ok({ documentType: "Factura", seriesName: "FCT", number: "0053", link: LINK });
  const pdf = new TextEncoder().encode("%PDF-1.4 test");

  it("ia linkul din Oblio și descarcă fișierul, fără să trimită tokenul la link", async () => {
    const f = fake((call) => (call.url === LINK ? { raw: pdf } : view));
    const got = await build(f).getInvoicePdf({ series: "FCT", number: "0053" });
    expect(new TextDecoder().decode(got.bytes)).toBe("%PDF-1.4 test");
    const lookup = f.api()[0]!;
    expect(lookup.url).toContain("/docs/invoice?");
    expect(new URL(lookup.url).searchParams.get("number")).toBe("0053");
    expect(f.api()[1]!.headers["Authorization"]).toBeUndefined();
  });

  it("o pagină web în loc de PDF dă un mesaj, nu un fișier stricat", async () => {
    const f = fake((call) => (call.url === LINK ? { raw: "<html></html>" } : view));
    const error = await failure(build(f).getInvoicePdf({ series: "FCT", number: "0053" }));
    expect(error.code).toBe("INVOICE_UNSUPPORTED");
    expect(error.message).not.toContain("hash-de-test");
  });

  it.each([
    "https://alt-domeniu.invalid/x.pdf",
    "http://www.oblio.eu/x.pdf",
    "https://www.oblio.eu.alt.invalid/x.pdf",
  ])("un link în afara Oblio («%s») nu se deschide", async (link) => {
    const f = fake(() => ok({ link }));
    const error = await failure(build(f).getProformaPdf({ series: "PRF", number: "1" }));
    expect(error.code).toBe("INVOICE_BAD_RESPONSE");
    expect(f.api()).toHaveLength(1);
  });
});

describe("testul conexiunii și nomenclatoarele", () => {
  const series = ok([
    { type: "Factura", name: "FCT", default: true },
    { type: "Proforma", name: "PRF" },
  ]);

  it("verifică seriile și nu emite nimic", async () => {
    const f = fake(() => series);
    expect(await build(f).testConnection()).toMatchObject({ ok: true });
    expect(f.api().every((c) => c.method === "GET")).toBe(true);
  });

  it.each([
    ["seria de facturi", { invoiceSeries: "ALTA" }],
    ["seria de proforme", { proformaSeries: "ALTA" }],
  ] as const)("spune când lipsește %s", async (label, over) => {
    const result = await build(
      fake(() => series),
      {
        credentials: { ...CREDS, ...over },
      },
    ).testConnection();
    expect(result.ok).toBe(false);
    expect(result.message).toContain(label);
  });

  it("citește firmele, seriile și gestiunile", async () => {
    const f = fake((call) => {
      if (call.url.includes("/companies")) return ok([{ cif: "RO1", company: "Firma de test" }]);
      if (call.url.includes("/management"))
        return ok([{ management: "Magazin", workStation: "Sediu" }, { management: "" }]);
      return series;
    });
    const provider = build(f);
    expect(await provider.listCompanies()).toEqual([{ cif: "RO1", name: "Firma de test" }]);
    expect(await provider.listSeries()).toEqual({ invoice: ["FCT"], proforma: ["PRF"] });
    expect(await provider.listManagements()).toEqual([
      { management: "Magazin", workStation: "Sediu" },
    ]);
  });
});

describe("linii cu cota 0 (firmă neplătitoare de TVA)", () => {
  const exempt = () => product({ taxRateBps: 0, taxMinor: 0 });

  it("iau numele cotei 0% din cont, nu numele cotei standard", () => {
    const body = buildOblioBody(
      { ...request(), lines: [exempt()] },
      { ...CREDS, zeroTaxName: "SFDD" },
      null,
      "invoice",
    );
    expect(body["products"]).toEqual([
      expect.objectContaining({ vatName: "SFDD", vatPercentage: 0 }),
    ]);
  });

  it("fără numele cotei 0% nu se trimite nimic: documentul așteaptă configurarea", async () => {
    const f = fake(() => ({ body: {} }));
    const provider = build(f);
    for (const issue of ["issueInvoice", "issueProforma"] as const) {
      await expect(provider[issue]({ ...request(), lines: [exempt()] })).rejects.toMatchObject({
        code: "INVOICE_NOT_CONFIGURED",
      });
    }
    expect(f.calls).toHaveLength(0);
  });
});
