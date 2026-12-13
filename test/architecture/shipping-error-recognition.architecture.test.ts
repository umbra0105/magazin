import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findClassChecks } from "../support/class-checks";

/**
 * Zona de livrare NU recunoaște erorile după clasă: curierii în execuție se țin pe proces și pot fi creați de altă copie a
 * modulelor decât cea care îi apelează, iar un refuz nerecunoscut oferea un transport mai ieftin. Se folosește `isErrorWithCode`
 * din `@ecom/shared`. Cazurile sintetice ale găsirii sunt în `checkout-error-recognition.architecture.test.ts`.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const FOLDERS = ["packages/core/src/shipping", "packages/integrations/src/shipping"];

const files = FOLDERS.flatMap((folder) =>
  readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => ({
      path: `${folder}/${name.replaceAll("\\", "/")}`,
      content: readFileSync(join(root, folder, name), "utf8"),
    })),
);

describe("recunoașterea erorilor în zona de livrare", () => {
  it("scanează sursa reală a serviciului și a adaptoarelor (nu trece în gol)", () => {
    for (const path of [
      "packages/core/src/shipping/shipping-service.ts",
      "packages/core/src/shipping/carrier-guard.ts",
      "packages/core/src/shipping/shipment-service.ts",
      "packages/integrations/src/shipping/wootpro.ts",
      "packages/integrations/src/shipping/sameday.ts",
    ]) {
      expect(
        files.map((file) => file.path),
        path,
      ).toContain(path);
    }
  });

  it("nicio verificare de clasă pe erori", () => {
    expect(findClassChecks(files)).toEqual([]);
  });
});
