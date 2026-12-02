"use client";

import { ArrowDown, ArrowUp, GripVertical, X } from "lucide-react";
import { useEffect, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { Badge, Button, Input, Label } from "@ecom/ui";
import type { ChosenProductView } from "@/lib/cms-products";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;
const p = m.productPicker;

export type ProductPickerResult =
  { ok: true; products: readonly ChosenProductView[] } | { ok: false; message?: string };

export interface ProductPickerProps {
  id: string;
  label: string;
  hint?: ReactNode;
  /** Identificatorii aleși, în ordine. */
  selected: readonly string[];
  max: number;
  canWrite: boolean;
  onChange: (ids: string[]) => void;
  search: (query: string) => Promise<ProductPickerResult>;
  /** Numele produselor alese pe care ecranul nu le știe încă. */
  describe?: (ids: string[]) => Promise<ProductPickerResult>;
  /** Produsele deja citite pe server. */
  initial?: readonly ChosenProductView[];
  /** Anunțul pentru cititoarele de ecran la scoaterea unui produs. */
  removedText?: (name: string) => string;
  /** Eroarea de validare a listei, sub ea. */
  error?: ReactNode;
  /** Atributele de accesibilitate ale grupului (eroarea câmpului). */
  groupProps?: Record<string, unknown>;
}

/**
 * Produse alese manual, în ordine (docs/17 §4, 6e): căutare după nume sau SKU, adăugare, ordine prin tragere (a browserului,
 * ca la categorii) sau cu săgeți, și scoatere. Se salvează doar identificatorii. Folosit de blocul «Produse» și de colecții.
 */
export function ProductPicker({
  id,
  label,
  hint,
  selected,
  max,
  canWrite,
  onChange,
  search: find,
  describe,
  initial,
  removedText = p.live.removed,
  error,
  groupProps,
}: ProductPickerProps) {
  /** `null` = produsul nu mai există. */
  const [known, setKnown] = useState<Readonly<Record<string, ChosenProductView | null>>>(() =>
    Object.fromEntries((initial ?? []).map((product) => [product.id, product])),
  );
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly ChosenProductView[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState<number | null>(null);
  const [searching, startSearch] = useTransition();

  const missing = selected.filter((one) => !(one in known)).join(",");
  useEffect(() => {
    if (missing === "" || !describe) return;
    const ids = missing.split(",");
    let live = true;
    describe(ids).then(
      (result) => {
        if (!live) return;
        if (!result.ok) return setProblem(result.message ?? m.editor.errors.generic);
        const found = new Map(result.products.map((product) => [product.id, product]));
        setKnown((current) => ({
          ...current,
          ...Object.fromEntries(ids.map((one) => [one, found.get(one) ?? null])),
        }));
      },
      () => live && setProblem(m.editor.errors.generic),
    );
    return () => {
      live = false;
    };
    // `describe` e o funcție nouă la fiecare desenare; se citește doar când apar produse necunoscute
  }, [missing]);

  const nameOf = (productId: string): string => {
    const product = known[productId];
    return product === undefined ? p.loading : product === null ? p.gone : product.title;
  };

  const search = () => {
    setProblem(null);
    startSearch(async () => {
      try {
        const result = await find(query);
        if (!result.ok) return setProblem(result.message ?? m.editor.errors.generic);
        setHits(result.products);
        setStatus(p.live.found(result.products.length));
      } catch {
        setProblem(m.editor.errors.generic);
      }
    });
  };

  const onSearchKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    // câmpul stă în formularul paginii: Enter caută, nu salvează ciorna
    event.preventDefault();
    search();
  };

  const add = (product: ChosenProductView) => {
    setKnown((current) => ({ ...current, [product.id]: product }));
    onChange([...selected, product.id]);
    setStatus(p.live.added(product.title, selected.length + 1));
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= selected.length || from === to) return;
    const next = [...selected];
    const [moved] = next.splice(from, 1);
    if (moved === undefined) return;
    next.splice(to, 0, moved);
    onChange(next);
    setStatus(p.live.moved(nameOf(moved), to + 1));
  };

  const remove = (productId: string) => {
    onChange(selected.filter((one) => one !== productId));
    setStatus(removedText(nameOf(productId)));
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-3" {...groupProps}>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-search`}>{p.search}</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-search`}
            className="min-w-0 flex-1"
            value={query}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onSearchKey}
          />
          <Button type="button" variant="outline" disabled={searching} onClick={search}>
            {searching ? p.searching : p.submit}
          </Button>
        </div>
      </div>
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {hits === null ? null : hits.length === 0 ? (
        <p className="text-body text-ink-secondary">{p.empty}</p>
      ) : (
        <ul data-product-results className="flex max-h-72 flex-col overflow-y-auto">
          {hits.map((product) => {
            const added = selected.includes(product.id);
            return (
              <li
                key={product.id}
                className="flex items-center gap-3 border-b border-line-subtle py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words text-body">{product.title}</span>
                  <span className="break-words text-label text-ink-secondary">
                    {p.sku(product.sku)}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={added || selected.length >= max}
                  aria-label={added ? p.addedNamed(product.title) : p.addNamed(product.title)}
                  onClick={() => add(product)}
                >
                  {added ? p.added : p.add}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium">{p.chosen(selected.length, max)}</p>
        {selected.length === 0 ? (
          <p className="text-body text-ink-secondary">{p.none}</p>
        ) : (
          <p className="hidden text-label text-ink-secondary sm:block">{p.drag}</p>
        )}
        {selected.length >= max ? <p className="text-label text-ink-secondary">{p.full}</p> : null}
        {hint ? <p className="text-label text-ink-secondary">{hint}</p> : null}
      </div>
      <ol data-product-chosen className="flex flex-col">
        {selected.map((productId, index) => {
          const product = known[productId];
          const name = nameOf(productId);
          return (
            <li
              key={productId}
              data-chosen={name}
              draggable={canWrite}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", productId);
                event.dataTransfer.effectAllowed = "move";
                setDragging(index);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => {
                if (dragging !== null) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null) move(dragging, index);
                setDragging(null);
              }}
              className="flex items-center gap-2 border-b border-line-subtle py-2"
            >
              <GripVertical
                aria-hidden="true"
                className="hidden size-4 shrink-0 cursor-grab text-ink-secondary sm:block"
              />
              <span className="flex min-w-0 flex-1 flex-col items-start">
                <span className="break-words text-body">{`${index + 1}. ${name}`}</span>
                {product ? (
                  <span className="break-words text-label text-ink-secondary">
                    {p.sku(product.sku)}
                  </span>
                ) : null}
                {product === null || (product && !product.visible) ? (
                  <Badge variant="warning" className="whitespace-normal">
                    {p.hidden}
                  </Badge>
                ) : null}
              </span>
              <span className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={m.editor.moveUp(name)}
                  title={m.editor.moveUpShort}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUp aria-hidden="true" className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={m.editor.moveDown(name)}
                  title={m.editor.moveDownShort}
                  disabled={index === selected.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDown aria-hidden="true" className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={p.remove(name)}
                  title={p.removeShort}
                  onClick={() => remove(productId)}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </span>
            </li>
          );
        })}
      </ol>
      {error}
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </fieldset>
  );
}
