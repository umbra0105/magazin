import { GA4_PIECE_UNIT } from "@ecom/shared";
import { describe, expect, it } from "vitest";
import { DEFAULT_MEASURE_UNIT_CODE } from "../inventory/constants";

describe("GA4: unitatea de bucată", () => {
  it("simbolul din modulul comun e unitatea implicită din nucleu", () => {
    expect(GA4_PIECE_UNIT).toBe(DEFAULT_MEASURE_UNIT_CODE);
  });
});
