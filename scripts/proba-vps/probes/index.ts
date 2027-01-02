/** Lista probelor, în ordinea rulării: întâi ce nu scrie nimic, apoi catalogul, comenzile și, la final, curățarea. */
import { click, expect, type Session } from "../browser";
import { SkipProbe, type Probe } from "../runner";
import { adminProbes } from "./admin";
import { catalogProbes, setStatus } from "./catalog";
import { findingProbes } from "./findings";
import { formProbes } from "./forms";
import { orderProbes } from "./orders";
import { publicProbes } from "./public";
import { shopProbes } from "./shop";

const cleanup: Probe<Session> = {
  id: "curatare",
  title: "Curățare: produsul probei trece pe «Ciornă», cuponul se dezactivează",
  async run(session) {
    if (!session.data.product && !session.data.coupon)
      throw new SkipProbe("Proba nu a creat nimic de pus deoparte.");
    const admin = await session.admin();
    const coupon = session.data.coupon;
    if (coupon)
      await session.check("cuponul probei", async () => {
        await session.goto(admin, "/admin/marketing/reduceri");
        await click(
          admin
            .getByRole("link", { name: new RegExp(`(Cupon ${session.data.tag}|${coupon})`) })
            .first(),
        );
        await click(admin.getByRole("button", { name: "Dezactivează" }));
        await expect(admin.getByRole("button", { name: "Activează", exact: true })).toBeVisible();
      });
    if (session.data.product)
      await session.check("produsul probei", () => setStatus(session, admin, "draft"));
  },
};

const pick = (probes: Probe<Session>[], ...ids: string[]) =>
  ids.map((id) => {
    const found = probes.find((probe) => probe.id === id);
    if (!found) throw new Error(`Probă necunoscută: ${id}`);
    return found;
  });

const all = [
  ...publicProbes,
  ...adminProbes,
  ...catalogProbes,
  ...shopProbes,
  ...orderProbes,
  ...formProbes,
  ...findingProbes,
  cleanup,
];

export const probes: Probe<Session>[] = pick(
  all,
  "sanatate",
  "antete",
  "www",
  "pagini-publice",
  "pagini-publice-telefon",
  "subsol-legal",
  "cookie",
  "pagina-404",
  "formulare-ro",
  "meniu-admin",
  "ecrane-admin",
  "ecrane-admin-telefon",
  "cauta-ecran",
  "drepturi",
  "panou",
  "categorie-noua",
  "produs",
  "produs-imagine",
  "stoc-comanda",
  "catalog-vitrina",
  "cautare-escape",
  "legaturi",
  "roboti",
  "garantie",
  "cos",
  "card-cos",
  "cos-schimbari",
  "cupon",
  "checkout-validare",
  "livrare-demo",
  "comanda",
  "confirmare-email",
  "comanda-cupon",
  "comanda-transfer",
  "urmarire",
  "comanda-admin",
  "expediere",
  "anulare",
  "retragere",
  "export-csv",
  "rapoarte",
  "contact",
  "newsletter",
  "cont-client",
  "pagina-cms",
  "jurnal",
  "curatare",
);
