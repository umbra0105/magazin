import { storeRo } from "./src/messages/store-ro.ts";
function walk(v: unknown, p: string) {
  if (typeof v === "function") {
    const s = String(v);
    if (s.length > 140) console.log(p + " :: " + s.replace(/\s+/g, " "));
  } else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) walk(x, p ? p + "." + k : k);
}
walk(storeRo, "");
