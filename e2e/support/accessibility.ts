import type { Page } from "@playwright/test";

/** Textele vizibile cu contrast sub prag și controalele fără nume, pe pagina curentă. */
export async function accessibilityProblems(page: Page): Promise<string[]> {
  // Se măsoară pagina așezată: câmpurile sunt oprite până la activare (`UntilActive`), iar la pornire culoarea lor trece lin
  // de la cea «oprită» la cea normală; o măsurătoare în mijlocul tranziției ar raporta o culoare care nu rămâne pe ecran.
  await page.waitForFunction(
    () =>
      !document.querySelector("[data-activating]") &&
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const rgba = (color: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r as number, g as number, b as number, (a as number) / 255];
    };
    const over = (top: number[], bottom: number[]) => [
      ...[0, 1, 2].map(
        (i) =>
          (top[i] as number) * (top[3] as number) +
          (bottom[i] as number) * (1 - (top[3] as number)),
      ),
      1,
    ];
    const background = (el: Element): number[] => {
      const layers: number[][] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        const color = rgba(getComputedStyle(node).backgroundColor);
        if ((color[3] as number) > 0) layers.push(color);
        if (color[3] === 1) break;
      }
      return layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255, 1]);
    };
    const luminance = (color: number[]) =>
      [0, 1, 2]
        .map((i) => (color[i] as number) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] as number), 0);
    const ratio = (a: number[], b: number[]) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
      return (high + 0.05) / (low + 0.05);
    };

    const problems: string[] = [];
    const root = document.querySelector('[data-surface="admin"]') as Element;
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      // previzualizarea din «Aspect» arată vitrina, nu adminul; elementele oprite sunt scutite de WCAG
      if (el.closest("[data-appearance-preview], :disabled, [aria-disabled='true'], .sr-only")) {
        continue;
      }
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const text = [...el.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? "")
        .join("")
        .trim();
      const style = getComputedStyle(el);
      if (text && !el.closest("option")) {
        const bg = background(el);
        const size = Number.parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        const value = ratio(over(rgba(style.color), bg), bg);
        if (value < (large ? 3 : 4.5) - 0.05) {
          problems.push(`contrast ${value.toFixed(2)}: «${text.slice(0, 40)}»`);
        }
      }
      if (el.matches('button, a[href], input:not([type="hidden"]), select, textarea')) {
        const labelled = (el as HTMLInputElement).labels?.length;
        const name =
          el.getAttribute("aria-label") ||
          el.getAttribute("aria-labelledby") ||
          el.getAttribute("title") ||
          el.textContent?.trim() ||
          el.querySelector("img[alt]:not([alt=''])");
        if (!labelled && !name) problems.push(`fără nume: ${el.outerHTML.slice(0, 80)}`);
      }
    }
    return problems;
  });
}
