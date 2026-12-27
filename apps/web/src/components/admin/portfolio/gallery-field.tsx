"use client";

import { ImageIcon } from "lucide-react";
import { useState } from "react";
import { Button, Input, Label } from "@ecom/ui";
import type { PortfolioGalleryItem } from "@ecom/core";
import { getMediaStatuses } from "@/app/(admin)/admin/media/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { FieldError, errorProps, type FieldErrors } from "@/components/admin/content/field-error";
import { MediaPicker } from "@/components/admin/media/media-picker";
import { getMessages } from "@/messages";
import { ItemControls } from "./item-controls";
import { movedItem, replacedItem, withoutItem } from "./reorder";

const m = getMessages().admin.portfolio.editor;
const fields = getMessages().admin.content.fields;

/** Câte fotografii se pot alege dintr-o dată din selector (limita selectorului). */
const PICK_MAX = 50;

/**
 * Galeria unei lucrări: miniatură, descriere, ordine și scoatere pentru fiecare fotografie; adăugarea deschide biblioteca
 * media (cu încărcare de pe telefon), iar alegerile se pun la sfârșit, în ordinea în care au fost bifate.
 */
export function GalleryField({
  items,
  thumbs,
  max,
  canPick,
  errors,
  onChange,
  onThumbs,
}: {
  items: readonly PortfolioGalleryItem[];
  thumbs: Readonly<Record<string, string>>;
  max: number;
  canPick: boolean;
  errors: FieldErrors;
  /** `moved` = pozițiile s-au schimbat, deci erorile de pe rândurile vechi nu mai sunt valabile. */
  onChange: (
    update: (before: PortfolioGalleryItem[]) => PortfolioGalleryItem[],
    moved: boolean,
  ) => void;
  onThumbs: (found: Record<string, string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const free = max - items.length;

  const add = async (ids: string[]) => {
    setOpen(false);
    const fresh = ids.filter((id) => !items.some((item) => item.mediaId === id)).slice(0, free);
    if (fresh.length === 0) return;
    onChange((before) => [...before, ...fresh.map((mediaId) => ({ mediaId, alt: "" }))], false);
    try {
      const result = await getMediaStatuses(fresh);
      if (!result.ok) return;
      onThumbs(
        Object.fromEntries(
          result.items.flatMap((item) => (item.thumb ? [[item.id, item.thumb.url]] : [])),
        ),
      );
      const alts = new Map(result.items.map((item) => [item.id, item.alt]));
      onChange(
        (before) =>
          before.map((item) =>
            item.alt === "" && alts.get(item.mediaId)
              ? { ...item, alt: alts.get(item.mediaId) as string }
              : item,
          ),
        false,
      );
    } catch {
      // previzualizarea e opțională
    }
  };

  return (
    <div className="flex flex-col gap-3" data-gallery-field>
      {items.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li
              key={item.mediaId}
              data-gallery-item
              className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3 sm:flex-row sm:items-start"
            >
              <div className="flex shrink-0 items-center justify-between gap-2">
                {thumbs[item.mediaId] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatură din biblioteca media, deja redimensionată
                  <img
                    src={thumbs[item.mediaId]}
                    alt=""
                    className="size-20 rounded-md bg-surface-card object-cover"
                  />
                ) : (
                  <span className="inline-flex items-center gap-2 text-label text-ink-secondary">
                    <ImageIcon aria-hidden="true" className="size-5" />
                    {m.photoMissing}
                  </span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Label htmlFor={`gallery-alt-${index}`}>{m.galleryAlt(index + 1)}</Label>
                <Input
                  id={`gallery-alt-${index}`}
                  value={item.alt}
                  maxLength={160}
                  autoComplete="off"
                  onChange={(event) =>
                    onChange(
                      (before) => replacedItem(before, index, { ...item, alt: event.target.value }),
                      false,
                    )
                  }
                  {...errorProps(errors, `gallery.${index}.mediaId`)}
                />
                <FieldError errors={errors} path={`gallery.${index}.mediaId`} />
              </div>
              <ItemControls
                what={m.photo(index + 1)}
                index={index}
                count={items.length}
                onMove={(step) => onChange((before) => movedItem(before, index, step), true)}
                onRemove={() => onChange((before) => withoutItem(before, index), true)}
              />
            </li>
          ))}
        </ol>
      ) : null}
      {!canPick ? (
        <p className="text-label text-ink-secondary">{fields.noMediaRight}</p>
      ) : free > 0 ? (
        <Button type="button" variant="outline" className="w-fit" onClick={() => setOpen(true)}>
          {m.galleryAdd}
        </Button>
      ) : (
        <p className="text-label text-ink-secondary">{m.galleryFull(max)}</p>
      )}
      <FieldError errors={errors} path="gallery" />
      {open
        ? // în afara formularului: selectorul are propriul formular de căutare
          adminPortal(
            <MediaPicker
              open
              mode="multiple"
              max={Math.min(free, PICK_MAX)}
              onClose={() => setOpen(false)}
              onConfirm={(ids) => void add(ids)}
            />,
          )
        : null}
    </div>
  );
}
