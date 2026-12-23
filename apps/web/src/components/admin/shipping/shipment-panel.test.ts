import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getMessages } from "@/messages";
import { ShipmentPanel, type ShipmentDto } from "./shipment-panel";

/**
 * Expedierea din detaliul comenzii, pentru un curier care nu mai e integrat (Sameday direct, scos în mini-faza `woot`): rămâne în
 * istoric, fără etichetă (nu mai există adaptor care s-o ceară) și cu o notă că anularea de aici nu o anulează la curier.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/(admin)/admin/comenzi/expediere-actions", () => ({}));

const m = getMessages().admin.shipping.panel;

const shipment = (over: Partial<ShipmentDto> = {}): ShipmentDto => ({
  id: "exp1",
  kind: "outbound",
  mode: "provider",
  provider: "wootpro",
  carrier: "wootPRO (agregator)",
  awb: "AWB-1",
  trackingUrl: null,
  status: "created",
  courierRemoved: false,
  codText: null,
  createdText: "azi",
  deliveredText: null,
  syncedText: null,
  events: [],
  ...over,
});

const render = (row: ShipmentDto) =>
  renderToStaticMarkup(
    h(ShipmentPanel, {
      orderId: "o1",
      shippingKind: "courier",
      canShip: false,
      canFulfill: true,
      hasActiveOutbound: true,
      shipments: [row],
      carrier: null,
      manualCarriers: [],
    }),
  );

const old = () =>
  shipment({
    provider: "sameday",
    carrier: "Sameday (direct, easybox)",
    awb: "SD-1",
    courierRemoved: true,
  });

describe("expediere la un curier care nu mai e integrat", () => {
  it("se vede în istoric (AWB și transportator), fără linkuri de etichetă, cu nota", () => {
    const html = render(old());
    expect(html).toContain("SD-1");
    expect(html).toContain("Sameday (direct, easybox)");
    expect(html).not.toContain("/eticheta");
    expect(html).toContain(m.courierRemoved);
    // se poate închide în magazin (marcată livrată sau anulată)
    expect(html).toContain(m.cancelAwb);
    expect(html).toContain(m.markDelivered);
  });

  it("o expediere la un curier integrat păstrează etichetele și nu primește nota", () => {
    const html = render(shipment());
    expect(html).toContain("/api/admin/expedieri/exp1/eticheta?format=pdf");
    expect(html).toContain("/api/admin/expedieri/exp1/eticheta?format=zpl");
    expect(html).not.toContain(m.courierRemoved);
  });
});
