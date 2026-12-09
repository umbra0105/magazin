"use server";

import { z } from "zod";
import { DiscountAdminError } from "@ecom/core";
import { discountValueText, getDiscountAdmin, moneyText } from "@/lib/discount-admin";
import { productFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile cupoanelor (Faza 17a). Toate cer `discounts.write` (căutarea de produse, `discounts.read`), verificat aici ȘI în
 * serviciu; validarea și auditul sunt în serviciu.
 */
const id = z.string().min(1).max(64);
const META = { entity: "discount" } as const;

const failure = (error: unknown) =>
  error instanceof DiscountAdminError
    ? { ok: false as const, code: error.code, message: error.message }
    : productFailure(error);

export const createDiscount = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      const created = await getDiscountAdmin().create(subject, input);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.create", ...META },
);

export const saveDiscount = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      const { id: discountId, ...data } = z.looseObject({ id }).parse(input);
      await getDiscountAdmin().update(subject, discountId, data);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.update", ...META },
);

export const setDiscountActive = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      const data = z.object({ id, isActive: z.boolean() }).parse(input);
      await getDiscountAdmin().setActive(subject, data.id, data.isActive);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.deactivate", ...META },
);

export const duplicateDiscount = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      const copy = await getDiscountAdmin().duplicate(subject, z.object({ id }).parse(input).id);
      return { ok: true as const, id: copy.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.create", ...META },
);

export const deleteDiscount = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      await getDiscountAdmin().delete(subject, z.object({ id }).parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.delete", ...META },
);

export const generateDiscounts = withPermission(
  "discounts.write",
  async (input: unknown, subject) => {
    try {
      const batch = await getDiscountAdmin().generate(subject, input);
      return { ok: true as const, ...batch };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.generate", ...META },
);

const products = (rows: { id: string; title: string; sku: string }[]) => ({
  ok: true as const,
  // vizibilitatea în magazin nu privește o excludere: nu se afișează semnul din editorul de conținut
  products: rows.map((row) => ({ ...row, visible: true })),
});

export const searchDiscountProducts = withPermission(
  "discounts.read",
  async (input: unknown, subject) => {
    try {
      const query = z.string().max(80).parse(input);
      return products(await getDiscountAdmin().searchProducts(subject, query));
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.products.search", ...META },
);

export const describeDiscountProducts = withPermission(
  "discounts.read",
  async (input: unknown, subject) => {
    try {
      const ids = z.array(id).max(500).parse(input);
      return products(await getDiscountAdmin().describeProducts(subject, ids));
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.products.read", ...META },
);

/** Lista, cu căutare și filtru: o acțiune, nu parametri de adresă, ca un cod căutat să nu ajungă în adresă sau în jurnale. */
export const listDiscounts = withPermission(
  "discounts.read",
  async (input: unknown, subject) => {
    try {
      const list = await getDiscountAdmin().list(subject, input);
      const money = await moneyText();
      return {
        ok: true as const,
        ...list,
        items: list.items.map((item) => ({ ...item, valueText: discountValueText(item, money) })),
      };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "discount.list", ...META },
);
