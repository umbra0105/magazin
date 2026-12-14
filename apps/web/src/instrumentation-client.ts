/**
 * Rulează în browser înaintea aplicației (convenția Next).
 *
 * Zod 4 încearcă `new Function` la prima validare, ca să compileze scheme mai rapide. Politica de conținut (Faza 18a) nu
 * permite `eval`, iar browserul raportează încercarea ca încălcare chiar dacă eroarea e prinsă. `jitless` o oprește. Cheia
 * e scrisă direct în configurația globală a Zod, ca Zod să nu intre în pachetul fiecărei pagini (contractul e verificat de
 * `instrumentation-client.test.ts`).
 */
const holder = globalThis as unknown as { __zod_globalConfig?: { jitless?: boolean } };
(holder.__zod_globalConfig ??= {}).jitless = true;

export {};
