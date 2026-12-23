import { describe, expect, it } from "vitest";
import type { InvoiceDetailDto } from "@ecom/core";
import { toInvoiceDocDto } from "./invoice-dto";

const at = new Date("2026-03-01T10:00:00Z");

const line = (kind: string, position: number) => ({
  position,
  title: kind,
  kind,
  quantityTicks: 10_000n,
  unitName: "buc",
  lineTotalMinor: 1_210,
  taxMinor: 210,
});

const doc = (kinds: string[]) =>
  ({
    id: "d1",
    orderId: "o1",
    kind: "storno",
    docKey: "storno:total",
    status: "queued",
    series: null,
    number: null,
    simulated: false,
    efacturaStatus: "pending",
    totalMinor: 0,
    taxMinor: 0,
    useStock: false,
    attempts: 0,
    issuedAt: null,
    createdAt: at,
    nextAttemptAt: null,
    lastError: null,
    lastErrorCode: null,
    events: [],
    lines: kinds.map((kind, i) => line(kind, i + 1)),
  }) as unknown as InvoiceDetailDto;

describe("toInvoiceDocDto: semnul rândurilor", () => {
  it("rândurile care se scad (reducere, voucher, deja rambursat) se arată cu minus; celelalte cu plus", () => {
    const dto = toInvoiceDocDto(
      doc(["product", "refund", "discount", "voucher", "refund_offset"]),
      { currency: "RON", locale: "ro-RO", timezone: "Europe/Bucharest" },
    );
    expect(
      dto.lines.map((l) => [l.kind, l.totalText.startsWith("-"), l.taxText.startsWith("-")]),
    ).toEqual([
      ["product", false, false],
      ["refund", false, false],
      ["discount", true, true],
      ["voucher", true, true],
      ["refund_offset", true, true],
    ]);
  });
});
