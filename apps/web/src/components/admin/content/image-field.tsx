"use client";

import { ImageIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@ecom/ui";
import { getMediaStatuses } from "@/app/(admin)/admin/media/actions";
import { MediaPicker } from "@/components/admin/media/media-picker";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";

const m = getMessages().admin.content.fields;

/**
 * O imagine din biblioteca media pentru un formular de conținut (banner, copertă de articol): miniatură, alegere și scoatere.
 * Textul alternativ e câmpul formularului. Alegerea se face doar cu `media.read`.
 */
export function ImageField({
  label,
  mediaId,
  thumb,
  canPick,
  onPick,
  error,
  groupProps,
}: {
  label: string;
  mediaId: string | null;
  thumb: string | undefined;
  canPick: boolean;
  /** `info` lipsește când biblioteca nu poate spune nimic despre fișier. */
  onPick: (mediaId: string | null, info?: { thumb: string | null; alt: string }) => void;
  error?: ReactNode;
  groupProps?: Record<string, unknown>;
}) {
  const [open, setOpen] = useState(false);

  const pick = async (ids: string[]) => {
    setOpen(false);
    const chosen = ids[0];
    if (!chosen) return;
    onPick(chosen);
    try {
      const result = await getMediaStatuses([chosen]);
      const item = result.ok ? result.items[0] : undefined;
      if (item) onPick(chosen, { thumb: item.thumb?.url ?? null, alt: item.alt });
    } catch {
      // previzualizarea e opțională
    }
  };

  return (
    <fieldset data-image-field={label} className="flex flex-col gap-2">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="text-label text-ink-secondary">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        {mediaId ? (
          thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- miniatură din biblioteca media, deja redimensionată
            <img
              src={thumb}
              alt=""
              className="size-20 rounded-md bg-surface-subtle object-contain"
            />
          ) : (
            <span className="inline-flex items-center gap-2 text-body text-ink-secondary">
              <ImageIcon aria-hidden="true" className="size-5" />
              {m.imageMissing}
            </span>
          )
        ) : null}
        {canPick ? (
          <Button
            type="button"
            variant="outline"
            aria-label={`${mediaId ? m.changeImage : m.chooseImage}: ${label}`}
            onClick={() => setOpen(true)}
            {...groupProps}
          >
            {mediaId ? m.changeImage : m.chooseImage}
          </Button>
        ) : (
          <span className="text-label text-ink-secondary">{m.noMediaRight}</span>
        )}
        {mediaId ? (
          <Button
            type="button"
            variant="ghost"
            aria-label={`${m.removeImage}: ${label}`}
            onClick={() => onPick(null)}
          >
            {m.removeImage}
          </Button>
        ) : null}
      </div>
      {error}
      {open
        ? // în afara formularului: selectorul are propriul formular de căutare
          adminPortal(
            <MediaPicker
              open
              mode="single"
              initialSelectedIds={mediaId ? [mediaId] : []}
              onClose={() => setOpen(false)}
              onConfirm={(ids) => void pick(ids)}
            />,
          )
        : null}
    </fieldset>
  );
}
