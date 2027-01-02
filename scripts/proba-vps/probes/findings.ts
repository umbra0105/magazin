/**
 * Constatări: verificări ale magazinului de care nu depinde nicio altă probă. Dacă pică, comenzile și celelalte probe
 * merg mai departe, iar în raport rămâne spus ce anume nu e în regulă.
 */
import { expect, type Session } from "../browser";
import { SkipProbe, type Probe } from "../runner";

export const findingProbes: Probe<Session>[] = [
  {
    id: "livrare-demo",
    title: "La finalizare există livrare cu tarifele tale, fără oferte de demonstrație",
    needs: ["checkout-validare"],
    async run(session) {
      const demo = (session.data.offers ?? []).filter((offer) => offer.includes("DEMO"));
      expect(
        demo,
        "La finalizare apare o livrare «DEMO»: o instalare reală nu are voie să arate tarife de demonstrație",
      ).toEqual([]);
      expect(
        session.data.deliveryUnavailable ?? false,
        "La finalizare scrie «Livrarea nu e disponibilă momentan»: completează tarifele (Setări → Zone de livrare) înainte de a primi comenzi",
      ).toBe(false);
    },
  },
  {
    id: "confirmare-email",
    title: "Pagina de confirmare nu spune că emailul nu se trimite",
    needs: ["comanda"],
    async run(session) {
      const text = session.data.confirmation;
      if (!text) throw new SkipProbe("Pagina de confirmare nu a fost citită.");
      expect(
        text,
        "Pagina de confirmare spune că emailul de confirmare nu se trimite, deși magazinul îl trimite",
      ).not.toContain("nu se trimite încă");
    },
  },
  {
    id: "cautare-escape",
    title: "Căutarea: textul rămâne în câmp după tasta Escape",
    needs: ["produs"],
    async run(session) {
      const page = await session.visitor();
      await session.goto(page, "/");
      const search = page.getByRole("combobox").first();
      await search.fill("pompa");
      await search.press("Escape");
      await expect(
        search,
        "După Escape textul din căutare se șterge, iar Enter caută nimic (lista de pași așteaptă să rămână)",
      ).toHaveValue("pompa", { timeout: 2_000 });
    },
  },
];
