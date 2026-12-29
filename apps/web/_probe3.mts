import { storeRo } from "./src/messages/store-ro.ts";
const want = process.argv.slice(2);
function walk(v: unknown, p: string) {
  if (typeof v === "string") console.log(p + " = " + v.slice(0, 110));
  else if (typeof v === "function") console.log(p + " = fn");
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) walk(x, p ? p + "." + k : k);
}
for (const w of want)
  walk(
    w.split(".").reduce((o: any, k) => o[k], storeRo as any),
    w,
  );
