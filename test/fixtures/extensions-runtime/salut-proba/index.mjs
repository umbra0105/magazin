// Extensie de comportament DE PROBĂ (Faza 19): un filtru de prezentare și un eveniment «comandă plasată». Trăiește în fixture-urile de
// test (NU în `extensions/` din depozit). Nu face nimic cu banii: schimbă doar un text afișat și, dacă i se cere, scrie o linie într-un fișier.
import { appendFileSync } from "node:fs";
import process from "node:process";

export default function register(api) {
  // «[[ext-proba]]» din slogan devine un text de probă; orice alt slogan rămâne neschimbat
  api.filter("storefront.tagline", (value) => ({
    text: value.text.replaceAll("[[ext-proba]]", "Slogan din extensie"),
  }));
  api.on("order.placed", (payload) => {
    const file = process.env.ECOM_EXT_PROBE_LOG;
    if (file) appendFileSync(file, `${payload.orderNumber} ${payload.eventId}\n`);
  });
}
