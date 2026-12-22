/**
 * DOAR în dezvoltare: pune în coada de imagini o lucrare pe care lucrătorul nu o poate face, ca să poți vedea în
 * «Sistem → Cozi de lucru» o lucrare eșuată și butonul «Reîncearcă». Nu atinge baza de date și niciun fișier.
 * Folosire: `npm.cmd run dev:queue-fail` (cu serverul de dezvoltare pornit).
 */
import { addUnprocessableMediaJob } from "../src/test-utils/failed-job";

try {
  process.loadEnvFile(new URL("../../../.env", import.meta.url));
} catch {
  // fără .env: variabilele vin din mediu
}

const redisUrl = process.env["REDIS_URL"];
if (process.env["NODE_ENV"] === "production" || !redisUrl) {
  console.error("Doar în dezvoltare, cu REDIS_URL setat.");
  process.exit(1);
}

const jobId = `media-proba-${Date.now()}`;
const probe = await addUnprocessableMediaJob({ redisUrl, jobId, marker: "proba" });
await probe.close();
console.log(`Am pus lucrarea ${jobId}. Deschide Sistem → Cozi de lucru și apasă «Reîncarcă».`);
