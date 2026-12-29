"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  EDITOR_SOURCE,
  FRAME_SOURCE,
  type EditorMessage,
  type Elsewhere,
  type FrameMessage,
  type FrameSelection,
} from "./protocol";

/**
 * Partea din PAGINĂ a editorului: clicurile nu mai urmează legăturile, ci spun editorului ce a fost apăsat, iar elementul
 * ales și cel de sub cursor primesc un chenar. Se pune doar în cadrul editorului, niciodată în paginile publice.
 */

/** Ce se apasă normal și în editare: derularea caruselului. */
const PASS_THROUGH = ".sec-carousel-buttons button";

const LINKS: readonly [string, (path: string) => Elsewhere][] = [
  ["/produs/", (path) => ({ kind: "product", slug: path.slice("/produs/".length) })],
  ["/lucrari", () => ({ kind: "works" })],
  ["/categorie/", () => ({ kind: "categories" })],
  ["/brand/", () => ({ kind: "brands" })],
  ["/blog/", () => ({ kind: "blog" })],
];

/** Un card de produs, de lucrare, de categorie… dintr-o secțiune: conținutul lui vine din altă parte. */
function elsewhereOf(target: Element): Elsewhere | undefined {
  const anchor =
    target.closest("a[href]") ??
    target.closest("article")?.querySelector('a[href^="/produs/"]') ??
    null;
  const href = anchor?.getAttribute("href");
  if (!href) return undefined;
  const path = href.split(/[?#]/)[0] ?? "";
  return LINKS.find(([prefix]) => path.startsWith(prefix))?.[1](path);
}

export function selectionOf(target: Element): FrameSelection | null {
  if (target.closest("[data-cms-title]")) return { title: true };
  const block = target.closest("[data-cms-block]");
  const blockId = block?.getAttribute("data-cms-block") ?? undefined;
  const field = target.closest("[data-cms-field]");
  if (blockId && field) {
    return { blockId, fields: (field.getAttribute("data-cms-field") ?? "").split(" ") };
  }
  const elsewhere = elsewhereOf(target);
  if (blockId) {
    if (elsewhere) return { blockId, elsewhere };
    const item = target.closest("[data-cms-item]")?.getAttribute("data-cms-item");
    return { blockId, ...(item && { item }) };
  }
  if (elsewhere) return { elsewhere };
  if (target.closest("footer")) return { elsewhere: { kind: "footer" } };
  if (target.closest("header")) return { elsewhere: { kind: "header" } };
  // deasupra paginii: anunțul și bannerul campaniei
  if (target.closest('[data-surface="storefront"]')) return { elsewhere: { kind: "banners" } };
  return null;
}

/** Dreptunghiul unui element; cele fără cutie proprie (`display: contents`) sunt cât conținutul lor. */
function rectOf(element: Element): DOMRect | null {
  const own = element.getBoundingClientRect();
  if (own.width > 0 || own.height > 0) return own;
  const range = document.createRange();
  range.selectNodeContents(element);
  const inner = range.getBoundingClientRect();
  return inner.width > 0 || inner.height > 0 ? inner : null;
}

function place(box: HTMLElement | null, element: Element | null): void {
  if (!box) return;
  const rect = element ? rectOf(element) : null;
  box.hidden = !rect;
  if (!rect) return;
  box.style.top = `${rect.top}px`;
  box.style.left = `${rect.left}px`;
  box.style.width = `${rect.width}px`;
  box.style.height = `${rect.height}px`;
}

function find(blockId: string | null, fields: readonly string[]): Element | null {
  if (!blockId) return null;
  const block = document.querySelector(`[data-cms-block="${CSS.escape(blockId)}"]`);
  if (!block) return null;
  for (const field of fields) {
    const path = CSS.escape(field);
    const found = block.querySelector(`[data-cms-field~="${path}"], [data-cms-item="${path}"]`);
    if (found) return found;
  }
  return block;
}

export function FrameBridge() {
  const router = useRouter();
  const hover = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = window.parent;
    if (parent === window) return;
    const post = (message: FrameMessage) => parent.postMessage(message, window.location.origin);
    let chosen: { blockId: string | null; fields: string[] } = { blockId: null, fields: [] };
    let under: Element | null = null;
    /** De derulat la selecție: o secțiune nouă apare abia după reîmprospătarea paginii. */
    let wanted = false;
    const scrollToChosen = () => {
      if (!wanted) return;
      const element = find(chosen.blockId, chosen.fields);
      const rect = element ? rectOf(element) : null;
      if (!rect) return;
      wanted = false;
      window.scrollBy({ top: rect.top - window.innerHeight / 4 });
    };
    const draw = () => {
      scrollToChosen();
      place(selected.current, find(chosen.blockId, chosen.fields));
      place(hover.current, under?.isConnected ? under : null);
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(PASS_THROUGH)) return;
      // nimic din pagină nu pornește: nici legături, nici formulare, nici butoane
      event.preventDefault();
      event.stopPropagation();
      const selection = selectionOf(target);
      if (selection) post({ source: FRAME_SOURCE, type: "select", selection });
    };
    const onSubmit = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const onOver = (event: MouseEvent) => {
      const target = event.target;
      under =
        target instanceof Element
          ? (target.closest("[data-cms-field]") ?? target.closest("[data-cms-block]"))
          : null;
      draw();
    };
    const onMessage = (event: MessageEvent<EditorMessage>) => {
      if (event.origin !== window.location.origin || event.source !== parent) return;
      const message = event.data;
      if (message?.source !== EDITOR_SOURCE) return;
      if (message.type === "refresh") {
        router.refresh();
        return;
      }
      chosen = { blockId: message.blockId, fields: message.fields };
      wanted = message.scroll;
      draw();
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("mouseover", onOver, true);
    window.addEventListener("message", onMessage);
    window.addEventListener("scroll", draw, true);
    window.addEventListener("resize", draw);
    // pagina reîmprospătată (după o salvare) își schimbă elementele: chenarul se mută după ele
    const observer = new MutationObserver(() => requestAnimationFrame(draw));
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    post({ source: FRAME_SOURCE, type: "ready" });
    return () => {
      observer.disconnect();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("mouseover", onOver, true);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("scroll", draw, true);
      window.removeEventListener("resize", draw);
    };
  }, [router]);

  return (
    <div aria-hidden="true">
      <div ref={hover} hidden data-cms-outline="hover" />
      <div ref={selected} hidden data-cms-outline="selected" />
    </div>
  );
}
