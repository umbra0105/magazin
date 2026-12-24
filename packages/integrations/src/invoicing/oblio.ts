import {
  IntegrationError,
  type ConnectionTestResult,
  type DocumentRef,
  type EfacturaStatus,
  type InvoiceDocLine,
  type InvoicePaymentType,
  type InvoicePdf,
  type InvoiceProvider,
  type InvoiceRequest,
  type IssuedDocument,
  type ReverseContext,
} from "@ecom/shared";
import {
  bucharestDate,
  callInvoiceProvider,
  isRecord,
  minorToDecimal,
  safeSnippet,
  ticksToDecimal,
} from "./http";
import { isOblioLink, OblioClient, type OblioClientOptions } from "./oblio-client";
import { readOblioProducts, type OblioProduct } from "../stock/oblio-stock";

/**
 * Adaptorul Oblio de facturare. ÎNCĂ NETESTAT CU UN CONT REAL: construit după documentația publică (https://www.oblio.eu/api) și
 * verificat doar cu răspunsuri SIMULATE; ce e presupus e scris în `docs/OBLIO-API.md`.
 *
 *  - nu salvează nimic în nomenclatorul Oblio (`client.save: 0`, `autocomplete: 0`, `product.save: 0`);
 *  - nu trimite e-Factura (`spvExtern` nu se folosește, endpointul de trimitere nu se apelează): se setează în contul Oblio;
 *  - fiecare emitere poartă `idempotencyKey` (identificatorul documentului din coada magazinului);
 *  - `useStock` doar când există gestiune de descărcare și TOATE liniile de marfă se descarcă;
 *  - stornoul e o factură cu referință la cea stornată (total: doar referința; parțial: cu cantități negative), fără `refund`,
 *    care ar șterge încasarea.
 */
export interface OblioCredentials {
  email: string;
  apiKey: string;
  /** CIF-ul firmei, ca în Oblio → Setări → Date firmă. */
  cif: string;
  invoiceSeries: string;
  proformaSeries: string;
  /** Numele cotei de TVA din cont (ex. «Normala»). */
  taxName: string;
  /** Numele cotei 0% din cont, pentru liniile fără TVA (firmă neplătitoare). Gol = astfel de documente așteaptă. */
  zeroTaxName?: string;
}

/** Gestiunea din care descarcă facturile. */
export interface OblioManagement {
  workStation: string;
  management: string;
}

export interface OblioOptions extends Omit<OblioClientOptions, "account"> {
  credentials: OblioCredentials;
  /** `null` = facturile nu descarcă stocul. */
  stock: OblioManagement | null;
}

const PAYMENT_TYPES: Readonly<Record<InvoicePaymentType, string>> = {
  "Card online": "Card",
  "Ordin plata": "Ordin de plata",
  Ramburs: "Ramburs",
};

function productBody(
  line: InvoiceDocLine,
  creds: OblioCredentials,
  management: string | null,
): Record<string, unknown> {
  const goods = line.kind === "product";
  return {
    name: line.name,
    ...(line.code ? { code: line.code } : {}),
    measuringUnit: line.unitName,
    quantity: ticksToDecimal(line.quantityTicks),
    price: minorToDecimal(line.unitPriceMinor),
    // o linie cu cota 0 nu pleacă niciodată cu numele cotei standard: furnizorul ar putea aplica acel procent
    vatName: line.taxRateBps === 0 ? creds.zeroTaxName : creds.taxName,
    vatPercentage: line.taxRateBps / 100,
    vatIncluded: 1,
    productType: goods ? "Marfa" : "Serviciu",
    ...(goods && management && line.dischargeStock ? { management } : {}),
    save: 0,
  };
}

function clientBody(request: InvoiceRequest): Record<string, unknown> {
  const c = request.client;
  return {
    cif: c.vatCode ?? "",
    name: c.name,
    rc: c.regCom ?? "",
    address: c.address,
    state: c.county,
    city: c.city,
    country: c.country,
    email: c.email ?? "",
    phone: c.phone ?? "",
    vatPayer: c.isTaxPayer ? 1 : 0,
    save: 0,
    autocomplete: 0,
  };
}

/** Datele clientului, ca să nu ajungă într-un mesaj de eroare. */
function clientSecrets(request: InvoiceRequest): string[] {
  const c = request.client;
  return [c.name, c.address, c.email, c.phone, c.vatCode, c.regCom].filter(
    (v): v is string => typeof v === "string" && v !== "",
  );
}

/**
 * Mișcă stocul: cere serviciul, există gestiune și toate liniile de marfă au stoc de mișcat. La un storno (cantități negative)
 * serviciul o cere doar când marfa trebuie repusă.
 */
function discharges(request: InvoiceRequest, stock: OblioManagement | null): boolean {
  return (
    request.useStock &&
    stock !== null &&
    request.lines.filter((l) => l.kind === "product").every((l) => l.dischargeStock)
  );
}

/** Corpul cererii de factură sau de proformă. */
export function buildOblioBody(
  request: InvoiceRequest,
  creds: OblioCredentials,
  stock: OblioManagement | null,
  kind: "invoice" | "proforma",
): Record<string, unknown> {
  const useStock = kind === "invoice" && discharges(request, stock);
  // gestiunea se scrie pe linii la factura care descarcă și la proformă (factura făcută din ea o preia)
  const management = stock && (kind === "proforma" || useStock) ? stock.management : null;
  const reference = kind === "invoice" ? (request.reversalOf ?? request.fromProforma) : null;
  // o factură dintr-o proformă și un storno iau clientul (și, la proformă, liniile) din documentul de referință
  const sendsClient = !reference;
  const sendsLines = !(kind === "invoice" && request.fromProforma);
  const body: Record<string, unknown> = {
    cif: creds.cif,
    issueDate: bucharestDate(request.issueDate),
    seriesName: kind === "invoice" ? creds.invoiceSeries : creds.proformaSeries,
    language: "RO",
    precision: 2,
    currency: request.currency,
    orderNumber: request.orderNumber,
    mentions: `Comanda ${request.orderNumber}`,
    idempotencyKey: request.idempotencyKey,
    sendEmail: request.sendEmail && request.client.email !== null ? 1 : 0,
    ...(stock && (!request.reversalOf || useStock) ? { workStation: stock.workStation } : {}),
    ...(sendsClient ? { client: clientBody(request) } : {}),
    ...(sendsLines
      ? { products: request.lines.map((line) => productBody(line, creds, management)) }
      : {}),
  };
  if (reference) {
    body["referenceDocument"] = {
      type: request.reversalOf ? "Factura" : "Proforma",
      seriesName: reference.series,
      number: reference.number,
    };
  }
  if (kind === "invoice") {
    body["useStock"] = useStock ? 1 : 0;
    if (request.payment && request.payment.valueMinor > 0) {
      body["collect"] = {
        type: PAYMENT_TYPES[request.payment.type],
        documentNumber: request.orderNumber,
        value: minorToDecimal(request.payment.valueMinor),
        issueDate: bucharestDate(request.issueDate),
      };
    }
  }
  return body;
}

/** «786.8100» → 78681. `null` dacă textul nu e o sumă cu cel mult 2 zecimale semnificative. */
function parseTotalMinor(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(-?)(\d{1,12})(?:\.(\d{1,4}))?$/.exec(value);
  if (!match) return null;
  const fraction = (match[3] ?? "").padEnd(4, "0");
  if (fraction.slice(2) !== "00") return null;
  const minor = Number(`${match[2]}${fraction.slice(0, 2)}`);
  return match[1] === "-" && minor !== 0 ? -minor : minor;
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

const records = (value: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(value)) {
    throw new IntegrationError("INVOICE_BAD_RESPONSE", "Oblio nu a întors o listă");
  }
  return value.filter(isRecord);
};

export class OblioProvider implements InvoiceProvider {
  readonly code = "oblio" as const;
  readonly label = "Oblio";
  readonly simulated = false;
  readonly reportsEfactura = false;
  private readonly client: OblioClient;

  constructor(private readonly options: OblioOptions) {
    this.client = new OblioClient({
      ...options,
      account: { email: options.credentials.email, apiKey: options.credentials.apiKey },
    });
  }

  private get creds(): OblioCredentials {
    return this.options.credentials;
  }

  private assertConfigured(kind: "invoice" | "proforma" | "document" | "account"): void {
    const c = this.creds;
    const missing =
      !c.email ||
      !c.apiKey ||
      (kind !== "account" && !c.cif) ||
      (kind === "invoice" && (!c.invoiceSeries || !c.taxName)) ||
      (kind === "proforma" && (!c.proformaSeries || !c.taxName));
    if (missing) {
      throw new IntegrationError(
        "INVOICE_NOT_CONFIGURED",
        "Oblio nu e configurat complet (cont, cheie, CIF, serie, cotă TVA)",
      );
    }
  }

  private assertZeroTaxName(lines: InvoiceRequest["lines"]): void {
    if (!this.creds.zeroTaxName && lines.some((line) => line.taxRateBps === 0)) {
      throw new IntegrationError(
        "INVOICE_NOT_CONFIGURED",
        "Documentul are linii fără TVA: completează în Setări → Facturare «Numele cotei 0% din cont»",
      );
    }
  }

  private documentFrom(
    data: unknown,
    efacturaStatus: EfacturaStatus,
    stockDischarged: boolean,
  ): IssuedDocument {
    const body = isRecord(data) ? data : {};
    const series = text(body["seriesName"]);
    const number = text(body["number"]);
    if (!series || !number) {
      throw new IntegrationError(
        "INVOICE_BAD_RESPONSE",
        "Oblio nu a întors seria și numărul documentului",
      );
    }
    const link = isOblioLink(body["link"]) ? body["link"] : null;
    const id = link ? new URL(link).searchParams.get("id") : null;
    return {
      series,
      number,
      providerRef: id ?? `${series}${number}`,
      viewUrl: link,
      simulated: false,
      efacturaStatus,
      stockDischarged,
      totalMinor: null,
      taxMinor: null,
    };
  }

  /** Totalul facturii cum îl vede Oblio (lista de facturi); `null` dacă nu se poate citi. */
  private async readTotal(doc: DocumentRef): Promise<number | null> {
    try {
      const data = await this.client.request({
        method: "GET",
        path: "/docs/invoice/list",
        bucket: "other",
        query: { cif: this.creds.cif, seriesName: doc.series, number: doc.number },
      });
      const found = records(data).filter(
        (item) => text(item["seriesName"]) === doc.series && text(item["number"]) === doc.number,
      );
      return found.length === 1 ? parseTotalMinor(found[0]!["total"]) : null;
    } catch {
      return null;
    }
  }

  private send(path: string, body: unknown, redact: readonly string[]): Promise<unknown> {
    return this.client.request({
      method: "POST",
      path,
      bucket: "documents",
      json: body,
      redact,
    });
  }

  async issueProforma(request: InvoiceRequest): Promise<IssuedDocument> {
    this.assertConfigured("proforma");
    this.assertZeroTaxName(request.lines);
    const body = buildOblioBody(request, this.creds, this.options.stock, "proforma");
    const data = await this.send("/docs/proforma", body, clientSecrets(request));
    return this.documentFrom(data, "not_applicable", false);
  }

  async issueInvoice(request: InvoiceRequest): Promise<IssuedDocument> {
    this.assertConfigured("invoice");
    // factura dintr-o proformă nu trimite linii: cota vine din proformă
    if (!request.fromProforma || request.reversalOf) this.assertZeroTaxName(request.lines);
    const body = buildOblioBody(request, this.creds, this.options.stock, "invoice");
    const data = await this.send("/docs/invoice", body, clientSecrets(request));
    const doc = this.documentFrom(data, "unknown", body["useStock"] === 1);
    return { ...doc, totalMinor: await this.readTotal(doc) };
  }

  async reverseInvoice(
    invoice: DocumentRef,
    issueDate: Date,
    context?: ReverseContext,
  ): Promise<IssuedDocument> {
    this.assertConfigured("invoice");
    const restock = context?.restock === true;
    const data = await this.send(
      "/docs/invoice",
      {
        cif: this.creds.cif,
        seriesName: this.creds.invoiceSeries,
        issueDate: bucharestDate(issueDate),
        referenceDocument: { type: "Factura", seriesName: invoice.series, number: invoice.number },
        useStock: restock ? 1 : 0,
        ...(context?.idempotencyKey ? { idempotencyKey: context.idempotencyKey } : {}),
      },
      [],
    );
    return this.documentFrom(data, "unknown", restock);
  }

  async cancelProforma(proforma: DocumentRef): Promise<void> {
    this.assertConfigured("document");
    await this.client.request({
      method: "PUT",
      path: "/docs/proforma/cancel",
      bucket: "documents",
      form: { cif: this.creds.cif, seriesName: proforma.series, number: proforma.number },
    });
  }

  /** Oblio nu are un endpoint de PDF: documentul dă un link, descărcat fără token și doar de la Oblio. */
  private async pdf(path: string, doc: DocumentRef): Promise<InvoicePdf> {
    this.assertConfigured("document");
    const data = await this.client.request({
      method: "GET",
      path,
      bucket: "other",
      query: { cif: this.creds.cif, seriesName: doc.series, number: doc.number },
    });
    const link = isRecord(data) ? data["link"] : null;
    if (!isOblioLink(link)) {
      throw new IntegrationError(
        "INVOICE_BAD_RESPONSE",
        "Oblio nu a dat un link valid al documentului",
      );
    }
    const call = await callInvoiceProvider(this.options.fetch, link, {
      method: "GET",
      headers: { Accept: "application/pdf" },
    });
    const isPdf =
      call.ok &&
      call.bytes.length > 4 &&
      new TextDecoder().decode(call.bytes.subarray(0, 4)) === "%PDF";
    if (!isPdf) {
      throw new IntegrationError(
        "INVOICE_UNSUPPORTED",
        "Oblio nu dă fișierul PDF direct: deschide documentul din contul Oblio",
      );
    }
    return { bytes: call.bytes, contentType: "application/pdf" };
  }

  getInvoicePdf(invoice: DocumentRef): Promise<InvoicePdf> {
    return this.pdf("/docs/invoice", invoice);
  }

  getProformaPdf(proforma: DocumentRef): Promise<InvoicePdf> {
    return this.pdf("/docs/proforma", proforma);
  }

  async getEfacturaStatus(): Promise<EfacturaStatus> {
    return "unknown";
  }

  async listCompanies(): Promise<Array<{ cif: string; name: string }>> {
    this.assertConfigured("account");
    const data = await this.client.request({
      method: "GET",
      path: "/nomenclature/companies",
      bucket: "other",
    });
    return records(data)
      .map((item) => ({ cif: text(item["cif"]), name: text(item["company"]) }))
      .filter((item) => item.cif !== "");
  }

  async listSeries(): Promise<{ invoice: string[]; proforma: string[] }> {
    this.assertConfigured("document");
    const data = records(
      await this.client.request({
        method: "GET",
        path: "/nomenclature/series",
        bucket: "other",
        query: { cif: this.creds.cif },
      }),
    );
    const names = (type: string): string[] =>
      data.filter((item) => text(item["type"]) === type).map((item) => text(item["name"]));
    return { invoice: names("Factura"), proforma: names("Proforma") };
  }

  async listManagements(): Promise<OblioManagement[]> {
    this.assertConfigured("document");
    const data = await this.client.request({
      method: "GET",
      path: "/nomenclature/management",
      bucket: "other",
      query: { cif: this.creds.cif },
    });
    return records(data)
      .map((item) => ({
        management: text(item["management"]),
        workStation: text(item["workStation"]),
      }))
      .filter((item) => item.management !== "");
  }

  /** O pagină din nomenclator, exact cum o întoarce Oblio: doar pentru scriptul de citire pornit de om (GET). */
  async readProductPage(offset: number): Promise<unknown[]> {
    this.assertConfigured("document");
    const data = await this.client.request({
      method: "GET",
      path: "/nomenclature/products",
      bucket: "other",
      query: { cif: this.creds.cif, includeUnsalable: "1", offset: String(offset) },
    });
    return Array.isArray(data) ? data : [];
  }

  /** Tot nomenclatorul de produse cu stocurile (doar citire, totul sau nimic). */
  async readProducts(): Promise<OblioProduct[]> {
    this.assertConfigured("document");
    return readOblioProducts(this.client, this.creds.cif);
  }

  /** Citește seriile: dovedește contul, cheia, CIF-ul și existența seriilor. Nu emite nimic. */
  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const series = await this.listSeries();
      const missing: string[] = [];
      const { invoiceSeries, proformaSeries } = this.creds;
      if (invoiceSeries && !series.invoice.includes(invoiceSeries)) {
        missing.push(`seria de facturi «${safeSnippet(invoiceSeries, 40)}»`);
      }
      if (proformaSeries && !series.proforma.includes(proformaSeries)) {
        missing.push(`seria de proforme «${safeSnippet(proformaSeries, 40)}»`);
      }
      if (missing.length > 0) {
        return {
          ok: false,
          message: `Conectat la Oblio, dar în cont nu există ${missing.join(" și ")}.`,
        };
      }
      return { ok: true, message: "Conectat la Oblio (autentificare, CIF și serii verificate)." };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof IntegrationError ? error.message : "Oblio nu poate fi contactat",
      };
    }
  }
}
