/**
 * Garda tarifelor DEMO de livrare. Tarifele demonstrative (`demo-rates.ts`) există DOAR în dezvoltare și în teste, printr-un
 * comutator explicit, oprit implicit: `ECOM_DEMO_SHIPPING=1`. Într-o instalare reală (`NODE_ENV=production`) comutatorul nu
 * are efect, iar pachetul de instalare nu îl pomenește. Suita E2E rulează pe build de producție, marcat `E2E_HARNESS=1`.
 */
export interface DemoShippingEnv {
  NODE_ENV?: string | undefined;
  E2E_HARNESS?: string | undefined;
  ECOM_DEMO_SHIPPING?: string | undefined;
}

export function isDemoShippingAllowed(env: DemoShippingEnv): boolean {
  if (env.ECOM_DEMO_SHIPPING !== "1") return false;
  return env.NODE_ENV !== "production" || env.E2E_HARNESS === "1";
}

export function readDemoShippingEnv(): DemoShippingEnv {
  return {
    NODE_ENV: process.env["NODE_ENV"],
    E2E_HARNESS: process.env["E2E_HARNESS"],
    ECOM_DEMO_SHIPPING: process.env["ECOM_DEMO_SHIPPING"],
  };
}
