import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Counter,
  Dialog,
  Drawer,
  DrawerSection,
  EmptyState,
  Input,
  KpiCard,
  Label,
  Pagination,
  Progress,
  RowHeader,
  SaveBar,
  Section,
  TabsFade,
  SegmentedBar,
  Select,
  Skeleton,
  Table,
  Tabs,
  TableCaption,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tr,
  TAB_LIST_CLASS,
  addToast,
  autoDismisses,
  filterChipClass,
  kpiCardVariants,
  pageWindow,
  removeToast,
  scrollEdges,
  segmentShares,
  tabClass,
  tablePriorityClass,
  tableStackClass,
  TOAST_LIMIT,
  useToast,
  type Segment,
  type ToastItem,
} from "@ecom/ui";

/**
 * Componentele din `@ecom/ui` (docs/17 §3), randate static: clasele de tokeni semantici, atributele de accesibilitate și logica
 * pură (starea notificărilor, părțile barei de stoc). Comportamentul în browser (focus, Esc, 560 px, notificări cu ceas, bara
 * laterală) e în `e2e/design-system.spec.ts`; valorile tokenilor, în `packages/core/src/branding/admin-tokens.test.ts`.
 */
const html = (element: ReactElement): string => renderToStaticMarkup(element);

describe("Button", () => {
  it("principalul ia culoarea din tokenul --action (derivat din magazin), nu o clasă de brand, și colțurile butoanelor", () => {
    const out = html(h(Button, null, "Salvează"));
    expect(out).toContain("bg-action");
    expect(out).toContain("text-action-fg");
    expect(out).not.toMatch(/bg-primary|text-primary/);
    expect(out).toContain("rounded-button");
    expect(out).toContain("border-action-edge");
    expect(out).toContain('type="button"');
  });

  it("secundar, terț și pericol au fiecare tokenii lor", () => {
    expect(html(h(Button, { variant: "outline" }, "x"))).toContain("border-line-control");
    expect(html(h(Button, { variant: "ghost" }, "x"))).toContain("hover:bg-surface-hover");
    const danger = html(h(Button, { variant: "destructive" }, "x"));
    expect(danger).toContain("text-tone-problem-fg");
    expect(danger).toContain("border-line-control");
  });

  it("«icon» are ținta de 44 px pe orice ecran tactil (pointer grosier), și peste lățimea de tabletă, unde înălțimea compactă coboară la 32 px", () => {
    const out = html(h(Button, { size: "icon", "aria-label": "Editează" }, "x"));
    expect(out).toContain("pointer-coarse:size-11");
  });

  it("variantele «ghost» și «icon» sunt butonul-pictogramă terț din docs/17: fără bordură și fără fundal în repaus, fundal la cursor, inel de focus", () => {
    const out = html(h(Button, { variant: "ghost", size: "icon", "aria-label": "Editează" }, "x"));
    const tag = /<button[^>]*>/.exec(out)?.[0] ?? "";
    expect(tag).not.toMatch(/(^|[ "])border([ "])/);
    expect(tag).not.toContain("bg-surface-page");
    expect(tag).toContain("hover:bg-surface-hover");
    expect(tag).toContain("focus-visible:ring-2");
    expect(tag).toContain("disabled:opacity-60");
  });

  it("mărimea «icon» e un pătrat cât înălțimea compactă, fără umplutură (butoane doar cu pictogramă și nume accesibil)", () => {
    const out = html(h(Button, { size: "icon", "aria-label": "Prag stoc mic: Alge" }, "x"));
    expect(out).toContain("size-(--control-h-compact)");
    expect(out).toContain("px-0");
    expect(out).not.toContain("h-(--control-h-compact) px-3");
    expect(out).toContain('aria-label="Prag stoc mic: Alge"');
  });

  it("înălțimea și mărimea textului vin din variabile (44/16 pe telefon, 36/14 de la md în sus)", () => {
    expect(html(h(Button, null, "x"))).toContain("h-(--control-h)");
    expect(html(h(Button, { size: "sm" }, "x"))).toContain("h-(--control-h-compact)");
    expect(html(h(Button, null, "x"))).toContain("text-(length:--button-text)");
    expect(html(h(Button, { size: "sm" }, "x"))).toContain("text-body");
  });

  it("inelul de focus e din brand și rămâne mereu vizibil la tastatură", () => {
    const out = html(h(Button, null, "x"));
    expect(out).toContain("focus-visible:ring-2");
    expect(out).toContain("focus-visible:ring-brand");
  });

  it("dezactivat: atributul ajunge pe buton", () => {
    expect(html(h(Button, { disabled: true }, "x"))).toContain("disabled");
  });
});

describe("câmpuri de formular", () => {
  it("Input: bordura de 3:1, text-model, rază, înălțime din variabilă, eroare din aria-invalid", () => {
    const out = html(h(Input, { placeholder: "Ex." }));
    expect(out).toContain("border-line-input");
    expect(out).toContain("placeholder:text-ink-placeholder");
    expect(out).toContain("h-(--control-h)");
    expect(out).toContain("text-(length:--control-text)");
    expect(out).toContain("aria-[invalid=true]:border-tone-problem-fg");
    expect(out).toContain("rounded-md");
  });

  it("Select și Textarea au același aspect ca Input", () => {
    for (const out of [html(h(Select)), html(h(Textarea))]) {
      expect(out).toContain("border-line-input");
      expect(out).toContain("text-(length:--control-text)");
    }
  });

  it("Label: 12 px, text secundar", () => {
    const out = html(h(Label, { htmlFor: "x" }, "Nume"));
    expect(out).toContain("text-label");
    expect(out).toContain("text-ink-secondary");
  });
});

describe("Badge și Counter", () => {
  it("fiecare dintre cele 5 tonuri folosește perechea lui fundal + text", () => {
    const cases = [
      ["neutral", "tone-neutral"],
      ["info", "tone-info"],
      ["success", "tone-success"],
      ["warning", "tone-warning"],
      ["danger", "tone-problem"],
    ] as const;
    for (const [variant, tone] of cases) {
      const out = html(h(Badge, { variant }, "Stare"));
      expect(out, variant).toContain(`bg-${tone}-bg`);
      expect(out, variant).toContain(`text-${tone}-fg`);
      expect(out).toContain("rounded-button");
      // mărimea de 12 px nu se pierde la îmbinarea cu clasa de culoare (cn cunoaște scara tipografică)
      expect(out).toContain("text-label");
      expect(out).not.toContain("border");
    }
  });

  it("textul stării se scrie mereu; punctul e decorativ (aria-hidden) și opțional", () => {
    const withDot = html(h(Badge, { dot: true }, "Neachitat"));
    expect(withDot).toContain("Neachitat");
    expect(withDot).toContain('aria-hidden="true"');
    expect(html(h(Badge, null, "Neachitat"))).not.toContain("aria-hidden");
  });

  it("Counter: brand cu text on-brand, cifre tabulare", () => {
    const out = html(h(Counter, null, "12"));
    expect(out).toContain("bg-brand");
    expect(out).toContain("text-on-brand");
    expect(out).toContain("text-label");
    expect(out).toContain("tabular-nums");
  });
});

describe("Card și Progress", () => {
  it("Card e plat: suprafața și colțurile cardului, bordură fină, fără umbră", () => {
    const out = html(h(Card, null, "x"));
    expect(out).toContain("bg-surface-subtle");
    expect(out).toContain("rounded-card");
    expect(out).toContain("border-line-subtle");
    expect(out).not.toContain("shadow");
  });

  it("CardTitle: h1 e titlu de pagină, restul titlu de secțiune", () => {
    expect(html(h(CardTitle, { as: "h1" }, "T"))).toMatch(/<h1[^>]*text-title/);
    expect(html(h(CardTitle, null, "T"))).toMatch(/<h2[^>]*text-section/);
  });

  it("Progress: valoare limitată la 0–100 și nume accesibil", () => {
    const out = html(h(Progress, { value: 140, label: "Import" }));
    expect(out).toContain('aria-valuenow="100"');
    expect(out).toContain('aria-label="Import"');
    expect(html(h(Progress, { label: "x" }))).not.toContain("aria-valuenow");
  });
});

describe("Table", () => {
  const table = (rows: ReactElement[], compact = false) =>
    html(
      h(
        Table,
        { compact },
        h(TableCaption, null, "Produse"),
        h(THead, null, h("tr", null, h(Th, null, "Produs"), h(Th, { numeric: true }, "Preț"))),
        h(TBody, null, ...rows),
      ),
    );

  it("antetele au scope=col, antet pe suprafața subtilă, titlu doar pentru cititoare de ecran", () => {
    const out = table([]);
    expect(out).toContain('scope="col"');
    expect(out).toContain("bg-surface-subtle");
    expect(out).toMatch(/<caption[^>]*sr-only/);
  });

  it("cifrele se aliniază la dreapta cu cifre tabulare", () => {
    const out = table([
      h(Tr, { key: "a" }, h(Td, null, "Pompă"), h(Td, { numeric: true }, "1.499,00")),
    ]);
    expect(out).toMatch(/<th[^>]*text-right/);
    expect(out).toMatch(/<td[^>]*text-right tabular-nums/);
  });

  it("rând de 48 px, compact 40 px, fără linii verticale", () => {
    const out = table([h(Tr, { key: "a" }, h(Td, null, "x"))], true);
    expect(out).toContain("h-(--row-h)");
    expect(out).toContain("group-data-[density=compact]/table:h-(--row-h-compact)");
    expect(out).toContain('data-density="compact"');
    expect(out).toContain("border-b border-line-subtle");
    expect(out).not.toMatch(/border-[lr]\b/);
  });

  it("rândul selectat: aria-selected și fundal hover", () => {
    const out = table([h(Tr, { key: "a", selected: true }, h(Td, null, "x"))]);
    expect(out).toContain('aria-selected="true"');
    expect(out).toContain("bg-surface-hover");
    expect(table([h(Tr, { key: "a" }, h(Td, null, "x"))])).not.toContain("aria-selected");
  });

  it("se derulează orizontal în propria regiune", () => {
    expect(table([])).toMatch(/^<div class="[^"]*overflow-x-auto/);
  });

  describe("prioritatea coloanelor (docs/17 §3): după lățimea tabelului, nu a ferestrei", () => {
    it("regiunea tabelului e container numit «table»: coloanele se ascund după el", () => {
      expect(table([])).toContain("@container/table");
      expect(table([])).toMatch(/^<div class="[^"]*overflow-x-auto/);
    });

    it("clasele fiecărei priorități: principala mereu, apoi 48rem, 60rem și 68rem de tabel", () => {
      expect(tablePriorityClass("primary")).toBe("group-data-[stacked]/table:@max-2xl/table:block");
      expect(tablePriorityClass("secondary")).toBe("hidden @3xl/table:table-cell");
      expect(tablePriorityClass("tertiary")).toBe("hidden @tier-3/table:table-cell");
      expect(tablePriorityClass("detail")).toBe("hidden @tier-4/table:table-cell");
    });

    it("Th și Td poartă prioritatea; fără prioritate rămân mereu vizibile", () => {
      const out = html(
        h(
          "table",
          null,
          h(
            "thead",
            null,
            h("tr", null, h(Th, null, "Produs"), h(Th, { priority: "secondary" }, "Fizică")),
          ),
          h(
            "tbody",
            null,
            h(
              "tr",
              null,
              h(Td, null, "a"),
              h(Td, { priority: "tertiary" }, "t"),
              h(Td, { priority: "detail" }, "b"),
            ),
          ),
        ),
      );
      expect(out).toMatch(/<th[^>]*>Produs/);
      expect(out).not.toMatch(/<th(?![^>]*hidden)[^>]*>Fizică/);
      expect(out).toMatch(/<th[^>]*hidden @3xl[^>]*>Fizică/);
      expect(out).toMatch(/<td[^>]*hidden @tier-3[^>]*>t/);
      expect(out).toMatch(/<td[^>]*hidden @tier-4[^>]*>b/);
      expect(out).not.toMatch(/<td[^>]*[ "]hidden[ "][^>]*>a</);
      expect(out).not.toMatch(/<th[^>]*[ "]hidden[ "][^>]*>Produs/);
    });
  });

  describe("modul stivuit sub 42rem de tabel (telefon): fiecare rând devine un card", () => {
    const card = () =>
      html(
        h(
          Table,
          { stacked: true },
          h(TableCaption, null, "Stoc"),
          h(
            THead,
            null,
            h(Tr, null, h(Th, null, "Produs"), h(Th, { numeric: true }, "Disponibil")),
          ),
          h(
            TBody,
            null,
            h(
              Tr,
              null,
              h(RowHeader, null, "Pompă"),
              h(Td, { numeric: true }, "40 buc"),
              h(Td, { stack: "actions" }, h("button", null, "Ajustează")),
              h(Td, { priority: "detail" }, "detaliu"),
              h(Td, null),
            ),
          ),
        ),
      );

    it("modul stivuit se pornește doar cu «stacked»: celelalte tabele rămân neatinse", () => {
      expect(card()).toContain("data-stacked");
      expect(table([])).not.toContain("data-stacked");
      // clasele de card sunt condiționate de atributul de pe tabel, nu aplicate oricărui tabel
      expect(card()).toContain("group-data-[stacked]/table:@max-2xl/table:flex");
    });

    it("tabelul, corpul și rândurile se așază ca blocuri și carduri flex; antetul rămâne doar pentru cititoare de ecran", () => {
      const out = card();
      expect(out).toMatch(/<table[^>]*@max-2xl\/table:block/);
      expect(out).toMatch(/<tbody[^>]*@max-2xl\/table:block/);
      expect(out).toMatch(/<thead[^>]*@max-2xl\/table:sr-only/);
      expect(out).toMatch(/<tr[^>]*@max-2xl\/table:flex[^>]*@max-2xl\/table:flex-wrap/);
      expect(out).toContain("@max-2xl/table:h-auto");
    });

    it("rolurile ARIA sunt explicite: tabelul își păstrează semantica și când se schimbă display-ul", () => {
      const out = card();
      expect(out).toMatch(/<table[^>]*role="table"/);
      expect(out).toMatch(/<thead[^>]*role="rowgroup"/);
      expect(out).toMatch(/<tbody[^>]*role="rowgroup"/);
      expect(out).toMatch(/<tr[^>]*role="row"/);
      expect(out).toMatch(/<th[^>]*role="columnheader"/);
      expect(out).toMatch(/<th[^>]*role="rowheader"[^>]*>Pompă/);
      expect(out).toMatch(/<td[^>]*role="cell"[^>]*>40 buc/);
    });

    it("titlul rândului și rândul de acțiuni ocupă toată lățimea cardului; celelalte celule stau pe aceeași linie", () => {
      const out = card();
      expect(out).toMatch(/<th[^>]*role="rowheader"[^>]*@max-2xl\/table:basis-full/);
      expect(out).toMatch(/<td[^>]*@max-2xl\/table:basis-full[^>]*><button/);
      expect(out).not.toMatch(/<td[^>]*basis-full[^>]*>40 buc/);
    });

    it("în card cifrele se aliniază la stânga și celulele goale dispar (fără goluri între linii)", () => {
      const out = card();
      expect(out).toMatch(/<td[^>]*text-right[^>]*@max-2xl\/table:text-left[^>]*>40 buc/);
      expect(out).toContain("@max-2xl/table:empty:hidden");
    });

    it("celulele nu mai au umplutură proprie în card (o dă rândul)", () => {
      const out = card();
      expect(out).toMatch(/<td[^>]*@max-2xl\/table:p-0[^>]*>40 buc/);
    });

    /** Ce se aplică în modul card: clasele listei pe rânduri (`group-data-[rows]`) sunt verificate separat. */
    const inCard = (text: string): string =>
      text
        .split(" ")
        .filter((token) => !token.startsWith("group-data-[rows]/"))
        .join(" ");

    it("«lead»: titlul umple restul primei linii, după casetă și imagine, fără să treacă pe linie nouă (și poate coborî sub lățimea textului)", () => {
      const out = html(
        h(
          Table,
          { stacked: true },
          h(
            TBody,
            null,
            h(
              Tr,
              null,
              h(Td, null, "bifă"),
              h(RowHeader, { stack: "lead" }, "Pompă"),
              h(Td, { stack: "actions" }, "acțiuni"),
            ),
          ),
        ),
      );
      const head = inCard(/<th[^>]*role="rowheader"[^>]*>/.exec(out)?.[0] ?? "");
      expect(head).toContain("@max-2xl/table:flex-1");
      // lățime minimă (12rem): fără ea baza 0 lasă celulele următoare pe aceeași linie și strânge titlul la câteva litere
      expect(head).toContain("@max-2xl/table:min-w-48");
      expect(head).not.toContain("@max-2xl/table:min-w-0");
      expect(head).not.toContain("basis-full");
      // celelalte două valori nu se schimbă: «actions» rămâne pe toată lățimea
      expect(out).toContain("@max-2xl/table:basis-full");
      expect(/<td[^>]*basis-full[^>]*>acțiuni/.test(out)).toBe(true);
      expect(inCard(tableStackClass("lead"))).toContain("flex-1");
      expect(inCard(tableStackClass("inline"))).toBe("");
    });

    it("«end»: celula rămâne pe linia ei și se împinge la dreapta cardului (acțiunea rândului lângă valori), fără linie proprie", () => {
      const out = html(
        h(
          Table,
          { stacked: true },
          h(TBody, null, h(Tr, null, h(Td, null, "preț"), h(Td, { stack: "end" }, "duplică"))),
        ),
      );
      const end = inCard(/<td[^>]*>duplică/.exec(out)?.[0] ?? "");
      expect(end).toContain("@max-2xl/table:ml-auto");
      expect(end).not.toContain("basis-full");
      expect(inCard(tableStackClass("end"))).toContain("ml-auto");
      // «actions» rămâne linie întreagă (Stoc), «inline» nu se schimbă
      expect(inCard(tableStackClass("actions"))).toContain("basis-full");
      expect(inCard(tableStackClass("inline"))).toBe("");
    });

    it("«corner»: celula stă în colțul din dreapta-sus al cardului (acțiunile rândului lângă nume, nu pe linie proprie), fără să ocupe loc în fluxul cardului", () => {
      const out = html(
        h(
          Table,
          { stacked: true },
          h(
            TBody,
            null,
            h(
              Tr,
              null,
              h(RowHeader, null, "Hayward"),
              h(Td, null, "42 produse"),
              h(Td, { stack: "corner" }, "acțiuni"),
            ),
          ),
        ),
      );
      const corner = inCard(/<td[^>]*>acțiuni/.exec(out)?.[0] ?? "");
      expect(corner).toContain("@max-2xl/table:absolute");
      expect(corner).toContain("@max-2xl/table:right-2");
      expect(corner).toContain("@max-2xl/table:top-1");
      expect(corner).not.toContain("basis-full");
      expect(corner).not.toContain("ml-auto");
      // rândul-card e poziționat (colțul se raportează la el), fără să se schimbe pentru tabelele neîn mod stivuit
      expect(/<tr[^>]*>/.exec(out)?.[0]).toContain("@max-2xl/table:relative");
      expect(html(h(Table, null, h(TBody, null, h(Tr, null, h(Td, null, "x")))))).not.toContain(
        "data-stacked",
      );
      expect(inCard(tableStackClass("inline"))).toBe("");
    });

    it('lista pe rânduri: clasele ei se aplică doar sub `data-rows`, iar `data-rows` există doar la `stacked="rows"`', () => {
      const table = (stacked: true | "rows") =>
        html(h(Table, { stacked }, h(TBody, null, h(Tr, null, h(Td, null, "x")))));
      expect(table("rows")).toContain("data-rows");
      expect(table(true)).not.toContain('data-rows="');
      for (const stack of ["inline", "value", "badge", "meta", "none"] as const) {
        const rows = tableStackClass(stack)
          .split(" ")
          .filter((token) => token.startsWith("group-data-[rows]/"));
        expect(rows.length, stack).toBeGreaterThan(0);
      }
    });

    it("coloanele ne-principale rămân ascunse și în card", () => {
      const out = card();
      expect(out).toMatch(/<td[^>]*hidden @tier-4[^>]*>detaliu/);
      expect(out).not.toMatch(/<td[^>]*hidden[^>]*@max-2xl\/table:block[^>]*>detaliu/);
    });
  });
});

describe("Tabs scrollabile (editarea produsului: 13 taburi, un singur rând)", () => {
  const tabs = [
    { id: "a", label: "General", panel: h("p", null, "A") },
    { id: "b", label: "Prețuri", panel: h("p", null, "B") },
  ];
  const render = (scrollable?: boolean) =>
    html(h(Tabs, { label: "Secțiuni", tabs, ...(scrollable !== undefined && { scrollable }) }));

  it("cu «scrollable» lista de taburi nu se rupe pe rânduri: derulează orizontal, iar tabul nu se strânge și nu se rupe", () => {
    const out = render(true);
    const list = /<div[^>]*role="tablist"[^>]*>/.exec(out)?.[0] ?? "";
    expect(list).toContain("overflow-x-auto");
    expect(list).toContain("flex-nowrap");
    const tab = /<button[^>]*role="tab"[^>]*>/.exec(out)?.[0] ?? "";
    expect(tab).toContain("shrink-0");
    expect(tab).toContain("whitespace-nowrap");
  });

  it("fără «scrollable» taburile rămân ca până acum (se rup pe rânduri)", () => {
    const out = render();
    const list = /<div[^>]*role="tablist"[^>]*>/.exec(out)?.[0] ?? "";
    expect(list).not.toContain("overflow-x-auto");
    expect(list).toContain("flex-wrap");
    expect(/<button[^>]*role="tab"[^>]*>/.exec(out)?.[0]).not.toContain("shrink-0");
  });
});

describe("Taburi derulabile: indicatorul «mai sunt taburi» (estompare pe margine)", () => {
  const list = (scrollLeft: number, clientWidth = 300, scrollWidth = 900) => ({
    scrollLeft,
    clientWidth,
    scrollWidth,
  });

  it("fără conținut ascuns nu apare niciun indicator", () => {
    expect(scrollEdges(list(0, 900, 900))).toEqual({ start: false, end: false });
    expect(scrollEdges(list(0, 900, 900.4))).toEqual({ start: false, end: false });
  });

  it("la început e ascuns conținutul din dreapta, în mijloc ambele margini, la capăt cel din stânga", () => {
    expect(scrollEdges(list(0))).toEqual({ start: false, end: true });
    expect(scrollEdges(list(200))).toEqual({ start: true, end: true });
    expect(scrollEdges(list(600))).toEqual({ start: true, end: false });
  });

  it("toleranță de 1 px (zecimale la derulare și la lățime): capătul atins e capăt", () => {
    expect(scrollEdges(list(0.5))).toEqual({ start: false, end: true });
    expect(scrollEdges(list(1.5))).toEqual({ start: true, end: true });
    expect(scrollEdges(list(599.5))).toEqual({ start: true, end: false });
    expect(scrollEdges(list(598.5))).toEqual({ start: true, end: true });
  });

  const fade = (edge: "start" | "end") => html(h(TabsFade, { edge }));

  it("TabsFade: gradient din tokenul de suprafață spre transparent, pe marginea cerută, ascuns pentru cititoare de ecran și fără captarea mouse-ului", () => {
    const start = fade("start");
    const end = fade("end");
    expect(start).toContain('data-tabs-fade="start"');
    expect(end).toContain('data-tabs-fade="end"');
    for (const out of [start, end]) {
      expect(out).toContain('aria-hidden="true"');
      expect(out).toContain("pointer-events-none");
      expect(out).toContain("from-surface-page");
      expect(out).toContain("to-transparent");
      expect(out).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
    expect(start).toContain("left-0");
    expect(start).toContain("bg-linear-to-r");
    expect(end).toContain("right-0");
    expect(end).toContain("bg-linear-to-l");
  });
});

describe("SaveBar și Section (pagina de editare, docs/17 §4.2)", () => {
  const labels = { save: "Salvează", saving: "Se salvează…", unsavedMark: "modificări nesalvate" };
  const bar = (props: Partial<Parameters<typeof SaveBar>[0]> = {}) =>
    html(
      h(SaveBar, {
        pending: false,
        canSave: true,
        dirty: false,
        status: null,
        problem: null,
        labels,
        ...props,
      }),
    );

  it("SaveBar e lipită jos (sticky, bottom-0), pe fundal propriu și cu linie deasupra: conținutul nu se vede prin ea", () => {
    const root = /<div[^>]*data-save-bar[^>]*>/.exec(bar())?.[0] ?? "";
    expect(root).toContain("sticky");
    expect(root).toContain("bottom-0");
    expect(root).toContain("bg-surface-page");
    expect(root).toContain("border-t");
    // linia de 1 px de deasupra e mai vizibilă decât liniile dintre secțiuni (conținutul trece pe sub bară)
    expect(root).toContain("border-line-control");
    expect(root).not.toContain("border-line-subtle");
    // fundal opac din token (nu `bg-surface-page/…`), fără umbră
    expect(root).not.toMatch(/bg-surface-page\//);
    expect(root).not.toMatch(/(^|[ "])shadow-/);
  });

  it("SaveBar secundară (a doua formă a unui tab): nu e lipită jos și are buton secundar, ca tabul să aibă o singură bară lipită și un singur buton principal", () => {
    const out = bar({ secondary: true });
    const root = /<div[^>]*data-save-bar[^>]*>/.exec(out)?.[0] ?? "";
    expect(root).not.toContain("sticky");
    expect(root).toContain("border-t");
    expect(root).toContain("border-line-control");
    expect(root).toContain("bg-surface-page");
    const button = /<button[^>]*type="submit"[^>]*>/.exec(out)?.[0] ?? "";
    expect(button).toContain("border-line-control");
    expect(button).not.toContain("bg-action");
    // principala rămâne principală
    expect(/<button[^>]*type="submit"[^>]*>/.exec(bar())?.[0]).toContain("bg-action");
  });

  it("SaveBar are butonul «Salvează» (trimite formularul); fără drept de salvare nu are buton", () => {
    expect(bar()).toMatch(/<button[^>]*type="submit"[^>]*>Salvează<\/button>/);
    expect(bar({ canSave: false })).not.toContain("<button");
    expect(bar({ pending: true })).toContain("Se salvează…");
  });

  it("SaveBar arată «modificări nesalvate» doar cu modificări și fără salvare în curs", () => {
    expect(bar({ dirty: true })).toMatch(/data-unsaved-mark[^>]*>modificări nesalvate</);
    expect(bar({ dirty: false })).not.toContain("data-unsaved-mark");
    expect(bar({ dirty: true, pending: true })).not.toContain("data-unsaved-mark");
  });

  it("SaveBar: starea e un status, iar o problemă o alertă în tonul Problemă (fără bordură roșie)", () => {
    expect(bar({ status: "Salvat." })).toMatch(/role="status"[^>]*>Salvat\./);
    const alert =
      /<p[^>]*role="alert"[^>]*>/.exec(bar({ problem: "Nu s-a putut salva." }))?.[0] ?? "";
    expect(alert).toContain("bg-tone-problem-bg");
    expect(alert).toContain("text-tone-problem-fg");
    expect(alert).not.toContain("border-danger");
  });

  const section = (props: { title?: string; description?: string } = {}) =>
    html(h(Section, { id: "s1", ...props, children: h("p", null, "conținut") }));

  it("Section: separată prin linie deasupra (nu prin casetă), legată de titlul ei", () => {
    const out = section({ title: "Descriere" });
    const root = /<section[^>]*>/.exec(out)?.[0] ?? "";
    expect(root).toContain("data-editor-section");
    expect(root).toContain("border-t");
    expect(root).toContain("border-line-subtle");
    expect(root).not.toMatch(/(^|[ "])border([ "])/);
    expect(root).toContain('aria-labelledby="s1-title"');
    expect(out).toMatch(/<h2[^>]*id="s1-title"[^>]*>Descriere<\/h2>/);
  });

  it("Section: prima secțiune a paginii nu are linie deasupra, iar descrierea e text secundar sub titlu", () => {
    const out = section({ title: "Date de bază", description: "Câmpurile de bază." });
    expect(/<section[^>]*>/.exec(out)?.[0]).toContain("first:border-t-0");
    expect(out).toMatch(/<p[^>]*text-ink-secondary[^>]*>Câmpurile de bază\.<\/p>/);
  });

  it("Section: fără titlu nu are antet și nu cere aria-labelledby", () => {
    const out = section();
    expect(out).not.toContain("<h2");
    expect(out).not.toContain("aria-labelledby");
  });
});

describe("Dialog și Drawer", () => {
  const noop = () => undefined;

  it("Dialog închis nu randează conținut; deschis are titlu legat de dialog", () => {
    const closed = html(
      h(Dialog, {
        open: false,
        onClose: noop,
        title: "Titlu",
        closeLabel: "Închide",
        children: "Corp",
      }),
    );
    expect(closed).not.toContain("Corp");
    const open = html(
      h(Dialog, {
        open: true,
        onClose: noop,
        title: "Titlu",
        closeLabel: "Închide",
        children: "Corp",
      }),
    );
    expect(open).toContain("Corp");
    expect(open).toMatch(/aria-labelledby="[^"]+"/);
    expect(open).toContain('aria-label="Închide"');
    expect(open).toContain("shadow-dialog");
    expect(open).toContain("backdrop:bg-scrim");
    expect(open).toContain("rounded-lg");
  });

  it("Dialog: lățimea maximă a apelantului o înlocuiește pe cea implicită", () => {
    const out = html(
      h(Dialog, {
        open: true,
        onClose: noop,
        title: "T",
        closeLabel: "x",
        className: "max-w-md",
        children: null,
      }),
    );
    expect(out).toContain("max-w-md");
    expect(out).not.toContain("max-w-2xl");
  });

  it("Drawer: săgeată înapoi cu nume, titlu, stare, acțiuni, secțiuni și acțiuni fixate jos", () => {
    const out = html(
      h(Drawer, {
        open: true,
        onClose: noop,
        title: "Comanda 1042",
        closeLabel: "Înapoi",
        status: h(Badge, null, "Achitat"),
        actions: h(Button, null, "Tipărește"),
        footer: h(Button, null, "Salvează"),
        children: h(DrawerSection, { title: "Rezumat", children: "Conținut" }),
      }),
    );
    expect(out).toContain('aria-label="Înapoi"');
    expect(out).toContain("Comanda 1042");
    expect(out).toContain("Achitat");
    expect(out).toContain("Tipărește");
    expect(out).toContain("<footer");
    expect(out).toContain("Rezumat");
    expect(out).toContain("shadow-drawer");
    expect(out).toContain("backdrop:bg-scrim");
    expect(out).toContain("md:w-(--drawer-w)");
    expect(out).toContain("w-full");
    expect(out).toContain("divide-line-subtle");
  });

  it("Drawer închis nu randează conținut", () => {
    const out = html(
      h(Drawer, { open: false, onClose: noop, title: "T", closeLabel: "x", children: "Corp" }),
    );
    expect(out).not.toContain("Corp");
  });
});

describe("stări: schelet și stare goală", () => {
  it("Skeleton e decorativ (aria-hidden), în fundal hover, cu puls doar fără mișcare redusă", () => {
    const out = html(h(Skeleton, { className: "h-4 w-40" }));
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("bg-surface-hover");
    expect(out).toContain("motion-safe:animate-pulse");
  });

  it("EmptyState: titlu, o frază și o singură acțiune; fără acțiune sau frază nu apar goluri", () => {
    const full = html(
      h(EmptyState, {
        title: "Nu ai produse",
        description: "Adaugă primul.",
        action: h(Button, null, "Adaugă"),
      }),
    );
    expect(full).toMatch(/<h2[^>]*>Nu ai produse<\/h2>/);
    expect(full).toContain("Adaugă primul.");
    expect(full).toContain("Adaugă</button>");
    const bare = html(h(EmptyState, { title: "Gol", as: "h3" }));
    expect(bare).toMatch(/<h3[^>]*>Gol<\/h3>/);
    expect(bare).not.toContain("<p");
    expect(bare).not.toContain("<button");
  });
});

describe("SegmentedBar", () => {
  const segments: Segment[] = [
    { key: "ok", label: "În stoc", value: 1180, tone: "ok" },
    { key: "low", label: "Stoc mic", value: 87, tone: "low" },
    { key: "out", label: "Epuizat", value: 0, tone: "out" },
  ];

  it("părțile ignoră valorile nule, negative sau nefinite și însumează 1", () => {
    const shares = segmentShares([
      ...segments,
      { key: "neg", label: "n", value: -3, tone: "neutral" },
      { key: "nan", label: "n", value: Number.NaN, tone: "neutral" },
      { key: "inf", label: "n", value: Number.POSITIVE_INFINITY, tone: "neutral" },
    ]);
    expect(shares.map((s) => s.segment.key)).toEqual(["ok", "low"]);
    expect(shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1, 10);
    expect(shares[0]?.share).toBeCloseTo(1180 / 1267, 10);
  });

  it("fără niciun element, nu împarte la zero", () => {
    expect(segmentShares([{ key: "a", label: "a", value: 0, tone: "ok" }])).toEqual([]);
    expect(segmentShares([])).toEqual([]);
  });

  it("bara e o imagine cu rezumat în aria-label; legenda are punct, etichetă și număr (starea nu e doar culoare)", () => {
    const out = html(h(SegmentedBar, { segments, label: "Stocul produselor" }));
    expect(out).toContain('role="img"');
    expect(out).toMatch(/aria-label="Stocul produselor: În stoc 1\.180, Stoc mic 87, Epuizat 0"/);
    expect(out).toContain("În stoc");
    expect(out).toContain("1.180");
    expect(out).toContain("bg-chart-1");
    expect(out).toContain("bg-chart-2");
    expect(out).toContain("bg-chart-3");
    // segmentul cu valoare 0 nu apare în bară, dar rămâne în legendă
    expect(out).not.toContain('data-segment="out"');
    expect(out).toContain("h-1.5");
    expect(out).toContain("rounded-full");
  });
});

describe("starea notificărilor (pură)", () => {
  const toast = (id: string, tone: ToastItem["tone"]): ToastItem => ({ id, tone, title: id });

  it("doar eroarea rămâne până e închisă", () => {
    expect(autoDismisses("success")).toBe(true);
    expect(autoDismisses("info")).toBe(true);
    expect(autoDismisses("warning")).toBe(true);
    expect(autoDismisses("danger")).toBe(false);
  });

  it("adaugă la sfârșit și șterge după id", () => {
    const list = addToast([toast("a", "info")], toast("b", "success"));
    expect(list.map((t) => t.id)).toEqual(["a", "b"]);
    expect(removeToast(list, "a").map((t) => t.id)).toEqual(["b"]);
    expect(removeToast(list, "x")).toHaveLength(2);
  });

  it(`la depășirea limitei (${TOAST_LIMIT}) pleacă cea mai veche care oricum dispare singură; erorile se păstrează`, () => {
    let list: ToastItem[] = [toast("err", "danger")];
    for (const id of ["a", "b", "c"]) list = addToast(list, toast(id, "info"));
    expect(list).toHaveLength(TOAST_LIMIT);
    list = addToast(list, toast("d", "success"));
    expect(list.map((t) => t.id)).toEqual(["err", "b", "c", "d"]);
  });

  it("dacă toate sunt erori, nu se pierde nicio eroare", () => {
    let list: ToastItem[] = [];
    for (let n = 0; n < TOAST_LIMIT + 2; n += 1) list = addToast(list, toast(`e${n}`, "danger"));
    expect(list).toHaveLength(TOAST_LIMIT + 2);
  });

  it("useToast în afara unui ToastProvider aruncă o eroare clară", () => {
    const Probe = () => {
      useToast();
      return null;
    };
    expect(() => html(h(Probe))).toThrow(/ToastProvider/);
  });
});

describe("Tab-uri ca legături (vederi ale unei pagini)", () => {
  it("activ: plin, în culoarea principală; celelalte: pe suprafața cardului, cu text secundar; colțurile butoanelor", () => {
    const active = tabClass(true);
    expect(active).toContain("bg-action");
    expect(active).toContain("font-medium");
    expect(active).toContain("text-action-fg");
    expect(active).toContain("rounded-button");
    const inactive = tabClass(false);
    expect(inactive).toContain("bg-surface-subtle");
    expect(inactive).toContain("text-ink-secondary");
    expect(inactive).not.toContain("bg-action");
    expect(inactive).toContain("rounded-button");
    expect(TAB_LIST_CLASS).toContain("flex-wrap");
  });

  it("țintă de 44 px pe telefon (înălțimea controlului) și focus vizibil", () => {
    expect(tabClass(false)).toContain("min-h-(--control-h)");
    expect(tabClass(true)).toContain("focus-visible:ring-brand");
  });
});

describe("pageWindow: ce numere de pagină se arată", () => {
  it("până la 7 pagini se arată toate", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("la început, la mijloc și la sfârșit: prima, ultima și vecinii paginii curente, cu «…» între ele", () => {
    expect(pageWindow(1, 10)).toEqual([1, 2, 3, 4, 5, "gap", 10]);
    expect(pageWindow(4, 10)).toEqual([1, 2, 3, 4, 5, "gap", 10]);
    expect(pageWindow(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    expect(pageWindow(6, 10)).toEqual([1, "gap", 5, 6, 7, "gap", 10]);
    expect(pageWindow(7, 10)).toEqual([1, "gap", 6, 7, 8, 9, 10]);
    expect(pageWindow(8, 10)).toEqual([1, "gap", 6, 7, 8, 9, 10]);
    expect(pageWindow(10, 10)).toEqual([1, "gap", 6, 7, 8, 9, 10]);
  });

  it("valori în afara intervalului sunt aduse în interval; niciodată un număr de două ori", () => {
    expect(pageWindow(0, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(99, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(1, 0)).toEqual([1]);
    for (let count = 1; count <= 30; count += 1) {
      for (let page = 1; page <= count; page += 1) {
        const numbers = pageWindow(page, count).filter((x): x is number => x !== "gap");
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(numbers).toContain(page);
        expect(numbers).toContain(1);
        expect(numbers).toContain(count);
        expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
      }
    }
  });
});

describe("Pagination (docs/17 §3)", () => {
  const props = {
    label: "Paginare",
    previousLabel: "Pagina anterioară",
    nextLabel: "Pagina următoare",
    pageLabel: (n: number) => `Pagina ${n}`,
    summary: (page: number, count: number) => `Pagina ${page} din ${count}`,
    hrefFor: (n: number) => `/lista?pagina=${n}`,
  };

  it("o singură pagină și nimic în stânga: nu se desenează nimic", () => {
    expect(html(h(Pagination, { ...props, page: 1, pageCount: 1 }))).toBe("");
  });

  it("o singură pagină, dar cu selectorul de rânduri pe pagină: bara rămâne (altfel nu te poți întoarce la 25)", () => {
    const out = html(
      h(Pagination, { ...props, page: 1, pageCount: 1, start: h("span", null, "Rânduri") }),
    );
    expect(out).toContain("Rânduri");
    expect(out).not.toContain("<a");
  });

  it("pagina curentă are aria-current și bordură; celelalte sunt legături cu adresa lor", () => {
    const out = html(h(Pagination, { ...props, page: 2, pageCount: 5 }));
    expect(out).toContain('aria-label="Paginare"');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-current="page"[^>]*>2</);
    expect(out).toContain('href="/lista?pagina=1"');
    expect(out).toContain('href="/lista?pagina=3"');
    expect(out).toContain("border-ink");
    expect(out).toContain('aria-label="Pagina 3"');
  });

  it("înapoi / înainte cu rel și nume accesibil; la capăt, butonul e dezactivat (fără adresă)", () => {
    const first = html(h(Pagination, { ...props, page: 1, pageCount: 4 }));
    expect(first).toContain('rel="next"');
    expect(first).not.toContain('rel="prev"');
    expect(first).toMatch(/<span[^>]*aria-disabled="true"[^>]*aria-label="Pagina anterioară"/);
    const last = html(h(Pagination, { ...props, page: 4, pageCount: 4 }));
    expect(last).toContain('rel="prev"');
    expect(last).not.toContain('rel="next"');
    expect(last).toMatch(/<span[^>]*aria-disabled="true"[^>]*aria-label="Pagina următoare"/);
  });

  it("rezumatul «Pagina 2 din 5» e text real (telefonul nu are numerele)", () => {
    expect(html(h(Pagination, { ...props, page: 2, pageCount: 5 }))).toContain("Pagina 2 din 5");
  });

  it("butoane de 32 px cu colțurile butoanelor de la md; 44 px pe telefon", () => {
    const out = html(h(Pagination, { ...props, page: 2, pageCount: 5 }));
    expect(out).toContain("md:size-8");
    expect(out).toContain("size-11");
    expect(out).toContain("rounded-button");
  });

  it("legăturile se pot desena cu componenta aplicației (renderLink), cu aceleași clase și atribute", () => {
    const out = html(
      h(Pagination, {
        ...props,
        page: 1,
        pageCount: 3,
        renderLink: ({ children, ...rest }) => h("a", { ...rest, "data-custom": "da" }, children),
      }),
    );
    expect(out).toContain('data-custom="da"');
  });
});

describe("KpiCard (card de indicator)", () => {
  it("fundal pastelat din tokeni, rază 12 px, fără bordură și fără umbră; textul rămâne principal", () => {
    for (const [tone, token] of [
      ["cyan", "bg-kpi-cyan"],
      ["green", "bg-kpi-green"],
      ["indigo", "bg-kpi-indigo"],
      ["peach", "bg-kpi-peach"],
    ] as const) {
      const out = kpiCardVariants({ tone });
      expect(out).toContain(token);
      expect(out).toContain("rounded-card");
      expect(out).toContain("text-ink");
      expect(out).not.toMatch(/border|shadow/);
    }
  });

  it("eticheta (12 px), cifra mare (28 px, tabulară) și detaliul; cifra poartă data-value", () => {
    const out = html(
      h(KpiCard, { tone: "green", label: "Stoc mic", value: "12", detail: "din care 3 epuizate" }),
    );
    expect(out).toContain("text-label");
    expect(out).toContain("text-kpi");
    expect(out).toContain("tabular-nums");
    expect(out).toContain("Stoc mic");
    expect(out).toMatch(/data-value[^>]*>12</);
    expect(out).toContain("din care 3 epuizate");
  });

  it("cifra poate fi și număr (nu doar text): același aspect de cifră mare", () => {
    const out = html(h(KpiCard, { tone: "peach", label: "Stoc mic", value: 5 }));
    expect(out).toContain("text-kpi");
    expect(out).toMatch(/data-value[^>]*>5</);
    expect(html(h(KpiCard, { tone: "peach", label: "Stoc mic", value: 0 }))).toMatch(
      /data-value[^>]*>0</,
    );
  });

  it("pe un card îngust suma se rupe între cifră și monedă, nu în mijlocul cuvântului", () => {
    // Intl pune între sumă și «RON» un spațiu care nu se rupe (U+00A0): cardul îl face spațiu obișnuit.
    const out = html(h(KpiCard, { tone: "cyan", label: "Medie", value: "183,25\u00a0RON" }));
    expect(out).toMatch(/data-value[^>]*>183,25 RON</);
    expect(out).not.toContain("\u00a0");
  });

  it("valoarea poate fi o pastilă (starea sincronizării) în loc de cifră", () => {
    const out = html(
      h(KpiCard, {
        tone: "cyan",
        label: "Sincronizare Oblio",
        value: h(Badge, { variant: "success" }, "La zi"),
      }),
    );
    expect(out).toContain("La zi");
    expect(out).not.toContain("text-kpi");
  });

  it("varianta interactivă (card-legătură) are inel de focus și cursor deasupra", () => {
    const out = kpiCardVariants({ tone: "peach", interactive: true });
    expect(out).toContain("focus-visible:ring-brand");
    expect(out).toContain("hover:");
  });
});

describe("etichetă de filtru eliminabilă", () => {
  it("nuanță din culoarea principală, 12 px, focus vizibil și țintă de cel puțin 32 px", () => {
    expect(filterChipClass).toContain("rounded-button");
    expect(filterChipClass).toContain("bg-surface-tint");
    expect(filterChipClass).toContain("text-ink");
    expect(filterChipClass).toContain("text-label");
    expect(filterChipClass).toContain("min-h-8");
    expect(filterChipClass).toContain("focus-visible:ring-brand");
  });
});
