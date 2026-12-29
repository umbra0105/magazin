import type { Page } from "@playwright/test";

/**
 * Verificarea automată de accesibilitate, fără dependențe noi: contrastul textului (WCAG 1.4.3), numele accesibil al
 * legăturilor, butoanelor și câmpurilor, `alt` la imagini, un singur `h1`, un singur `main`, limba paginii. Fundalul
 * unui text se compune din ce e chiar sub el (antetul transparent peste prima secțiune inclus). Textul de peste o
 * fotografie sau un degrade nu se poate măsura și se numără separat.
 */
export interface AccessibilityReport {
  problems: string[];
  /** Câte texte au contrast măsurat și câte nu s-au putut măsura (peste fotografie sau degrade). */
  measured: number;
  unmeasured: number;
}

export async function accessibilityReport(page: Page): Promise<AccessibilityReport> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    type Color = [number, number, number, number];
    const parse = (value: string): Color => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: Color, bottom: Color): Color => [
      top[0] * top[3] + bottom[0] * (1 - top[3]),
      top[1] * top[3] + bottom[1] * (1 - top[3]),
      top[2] * top[3] + bottom[2] * (1 - top[3]),
      1,
    ];
    const luminance = ([r, g, b]: Color): number => {
      const channel = (value: number) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: Color, b: Color): number => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (light + 0.05) / (dark + 0.05);
    };

    const hidden = (element: Element): boolean => {
      if (element.closest("[aria-hidden='true'], [inert], [hidden]")) return true;
      const style = getComputedStyle(element);
      return style.visibility === "hidden" || element.getClientRects().length === 0;
    };
    const describe = (element: Element): string =>
      `${element.tagName.toLowerCase()}.${String(element.getAttribute("class") ?? "").split(" ")[0]} «${(element.textContent ?? "").trim().slice(0, 40)}»`;

    /** Fundalul de sub text, sau `null` când e o fotografie ori un degrade. */
    const backdrop = (element: Element, x: number, y: number): Color | null | "covered" => {
      const stack = document.elementsFromPoint(x, y);
      const start = stack.findIndex((one) => one === element || element.contains(one));
      if (start < 0) return "covered";
      const layers: Color[] = [];
      for (const one of stack.slice(start)) {
        const style = getComputedStyle(one);
        if (/^(IMG|VIDEO|CANVAS)$/.test(one.tagName) || style.backgroundImage !== "none") {
          return null;
        }
        const color = parse(style.backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 0.999) break;
      }
      return layers.reduceRight<Color>((below, layer) => over(layer, below), [255, 255, 255, 1]);
    };

    const problems: string[] = [];
    let measured = 0;
    let unmeasured = 0;

    for (const element of document.querySelectorAll("body *")) {
      const own = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
      );
      if (!own || hidden(element) || element.closest("select, option, :disabled")) continue;
      let opacity = 1;
      for (let node: Element | null = element; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity);
      }
      if (opacity === 0) continue;
      element.scrollIntoView({ block: "center", behavior: "instant" });
      const rect = element.getClientRects()[0];
      // textul doar pentru cititoarele de ecran are o cutie de un pixel
      if (!rect || rect.width < 3 || rect.height < 3) continue;
      const ground = backdrop(
        element,
        rect.left + Math.min(rect.width / 2, 8),
        rect.top + rect.height / 2,
      );
      if (ground === "covered") continue;
      if (ground === null) {
        unmeasured += 1;
        continue;
      }
      const style = getComputedStyle(element);
      const ink = parse(style.color);
      const text = over([ink[0], ink[1], ink[2], ink[3] * opacity], ground);
      const size = Number.parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const value = ratio(text, ground);
      measured += 1;
      if (value < (large ? 3 : 4.5) - 0.02) {
        problems.push(`contrast ${value.toFixed(2)}: ${describe(element)}`);
      }
    }
    window.scrollTo(0, 0);

    for (const element of document.querySelectorAll(
      "a[href], button, input:not([type='hidden']), select, textarea, [role='button']",
    )) {
      if (hidden(element)) continue;
      const labelled = (element.getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((id) => (id ? (document.getElementById(id)?.textContent ?? "") : ""))
        .join(" ");
      const labels = [...((element as HTMLInputElement).labels ?? [])]
        .map((label) => label.textContent ?? "")
        .join(" ");
      const name = [
        element.getAttribute("aria-label"),
        labelled,
        labels,
        element.textContent,
        element.getAttribute("title"),
        ...[...element.querySelectorAll("img")].map((image) => image.alt),
      ]
        .join("")
        .trim();
      if (name === "") problems.push(`fără nume: ${element.outerHTML.slice(0, 120)}`);
    }
    for (const image of document.querySelectorAll("img:not([alt])")) {
      problems.push(`imagine fără alt: ${image.outerHTML.slice(0, 120)}`);
    }
    const headings = document.querySelectorAll("h1").length;
    if (headings !== 1) problems.push(`h1: ${headings}`);
    const mains = document.querySelectorAll("main").length;
    if (mains !== 1) problems.push(`main: ${mains}`);
    if (!document.documentElement.lang) problems.push("pagina nu are limbă");
    return { problems, measured, unmeasured };
  });
}
