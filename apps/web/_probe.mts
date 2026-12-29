import { storeRo } from "./src/messages/store-ro.ts";
let strings = 0,
  funcs: string[] = [],
  arrays: string[] = [],
  other: string[] = [];
function walk(v: unknown, p: string) {
  if (typeof v === "string") strings++;
  else if (typeof v === "function")
    funcs.push(p + " :: " + String(v).replace(/\s+/g, " ").slice(0, 150));
  else if (Array.isArray(v)) {
    arrays.push(p + " " + v.length + " " + typeof v[0]);
    v.forEach((x, i) => walk(x, p + "." + i));
  } else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) walk(x, p ? p + "." + k : k);
  else other.push(p + " " + typeof v);
}
walk(storeRo, "");
console.log({ strings, funcs: funcs.length, arrays: arrays.length, other });
console.log(arrays.join("\n"));
console.log(funcs.join("\n"));
for (const k of Object.keys(storeRo))
  console.log("TOP", k, Object.keys((storeRo as any)[k]).join(","));
