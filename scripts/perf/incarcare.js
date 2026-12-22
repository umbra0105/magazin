// Proba de încărcare k6 (Faza 20b, docs/PERFORMANTA.md «Încărcare»). NUMAI pe un server de probă cu bază de probă:
// scenariul „checkout” plasează comenzi reale în baza serverului testat.
//
// Rulare (imaginea Docker `grafana/k6`, nimic instalat în repo):
//   docker run --rm -i -e BASE_URL=http://host.docker.internal:3210 -e HOST_HEADER=localhost:3210 ... grafana/k6 run - < scripts/perf/incarcare.js
//
// Variabile: BASE_URL, HOST_HEADER, SCENARIU (pdp | checkout), VUS, DURATA, PRODUSE (sluguri, cu virgulă);
// pentru „checkout” și: PRODUS_CHECKOUT, VARIANTA, ETICHETA (marchează adresele de email, pentru curățare),
// ACTIUNE_ADAUGA, ACTIUNE_PREVIZUALIZARE, ACTIUNE_PLASARE (antetul `Next-Action` din build-ul testat, citit din
// unealta de dezvoltator a browserului), OFERTA, TOTAL (bani), ACORD (versiunea textului acceptat).
/* global __ENV, __VU, __ITER, console -- variabilele puse de k6 la rulare */
import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

const BASE = __ENV.BASE_URL;
const HOST = __ENV.HOST_HEADER;
const PRODUCTS = (__ENV.PRODUSE || "").split(",");
const placed = new Counter("comenzi_plasate");
const refused = new Counter("comenzi_refuzate");

export const options = {
  vus: Number(__ENV.VUS || 1),
  duration: __ENV.DURATA || "60s",
  summaryTrendStats: ["avg", "p(50)", "p(95)", "p(99)", "max"],
};

/** O adresă de client diferită la fiecare parcurgere, ca limitele de cereri pe IP să nu oprească proba. */
function clientIp() {
  const n = __VU * 100000 + __ITER;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

function uuid() {
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

function params(jar, ip, extra) {
  return {
    jar,
    headers: Object.assign({ Host: HOST, "X-Forwarded-For": ip }, extra || {}),
  };
}

function page(jar, ip, path) {
  const response = http.get(`${BASE}${path}`, params(jar, ip));
  check(response, { "pagina 200": (r) => r.status === 200 });
  return response;
}

function action(jar, ip, path, id, args) {
  const response = http.post(
    `${BASE}${path}`,
    JSON.stringify(args),
    params(jar, ip, {
      Origin: `http://${HOST}`,
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
      "Next-Action": id,
    }),
  );
  check(response, { "acțiune 200": (r) => r.status === 200 });
  return response;
}

function checkout() {
  const jar = new http.CookieJar();
  const ip = clientIp();
  const product = `/produs/${__ENV.PRODUS_CHECKOUT}`;
  page(jar, ip, product);
  action(jar, ip, product, __ENV.ACTIUNE_ADAUGA, [
    { variantId: __ENV.VARIANTA, quantityTicks: "10000" },
  ]);
  page(jar, ip, "/cos");
  page(jar, ip, "/checkout");
  const destination = { countyCode: 1, localityCode: 1026, postalCode: "510005" };
  action(jar, ip, "/checkout", __ENV.ACTIUNE_PREVIZUALIZARE, [
    { destination, offerCode: __ENV.OFERTA, paymentMethod: "cod", vatId: null },
  ]);
  const result = action(jar, ip, "/checkout", __ENV.ACTIUNE_PLASARE, [
    {
      idempotencyKey: uuid(),
      expectedTotalMinor: Number(__ENV.TOTAL),
      contact: {
        email: `k6-${__ENV.ETICHETA}-${__VU}-${__ITER}@example.test`,
        phone: "0722 123 456",
      },
      shipping: {
        fullName: "Client de Probă",
        phone: "0722 123 456",
        countyCode: 1,
        localityCode: 1026,
        street: "Str. Exemplu 1",
        postalCode: "510005",
      },
      shippingOfferCode: __ENV.OFERTA,
      billing: { sameAsShipping: true },
      company: null,
      paymentMethod: "cod",
      installation: { requested: false },
      consent: { accepted: true, version: __ENV.ACORD },
    },
  ]);
  const body = String(result.body);
  if (/"ok":true,"number":/.test(body)) placed.add(1);
  else {
    refused.add(1);
    console.log(`refuz: ${(body.match(/"code":"[^"]+"/) || [body.slice(0, 200)])[0]}`);
  }
}

export default function () {
  if (__ENV.SCENARIU === "checkout") return checkout();
  const slug = PRODUCTS[Math.floor(Math.random() * PRODUCTS.length)];
  page(new http.CookieJar(), clientIp(), `/produs/${slug}`);
}
