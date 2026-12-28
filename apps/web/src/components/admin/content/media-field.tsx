"use client";

import { ImageIcon } from "lucide-react";
import { useState } from "react";
import type { MediaFieldValue } from "@ecom/core";
import { Button, Input, Label } from "@ecom/ui";
import { getMediaStatuses } from "@/app/(admin)/admin/media/actions";
import { MediaPicker } from "@/components/admin/media/media-picker";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";
import { FieldError, errorProps } from "./field-error";
import type { FieldControlProps } from "./field-types";

const m = getMessages().admin.content.fields;

/** O imagine din biblioteca media, cu textul alternativ obligatoriu. Alegerea se face doar cu `media.read`. */
export function MediaField({ id, path, label, value, onChange, errors, env }: FieldControlProps) {
  const media = (value ?? null) as MediaFieldValue | null;
  const [open, setOpen] = useState(false);
  const thumb = media ? env.thumbs[media.mediaId] : undefined;
  const name = path.split(".").at(-1);
  const own = name === "mobileImage" || name === "beforeImage" ? m.secondImage[name] : null;

  const pick = async (ids: string[]) => {
    setOpen(false);
    const mediaId = ids[0];
    if (!mediaId) return;
    onChange({ mediaId, alt: media?.alt ?? "" });
    try {
      const result = await getMediaStatuses([mediaId]);
      if (!result.ok) return;
      const item = result.items[0];
      if (item?.thumb) env.setThumb(mediaId, item.thumb.url);
      // textul alternativ din bibliotecă, dacă administratorul n-a scris altul
      if (item?.alt && !media?.alt) onChange({ mediaId, alt: item.alt });
    } catch {
      // previzualizarea e opțională
    }
  };

  return (
    <fieldset
      data-media-field={path}
      className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-3"
    >
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="text-label text-ink-secondary">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        {media ? (
          thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- miniatură din biblioteca media, deja redimensionată
            <img src={thumb} alt="" className="size-20 rounded-md bg-surface-page object-contain" />
          ) : (
            <span className="inline-flex items-center gap-2 text-body text-ink-secondary">
              <ImageIcon aria-hidden="true" className="size-5" />
              {m.imageMissing}
            </span>
          )
        ) : null}
        {env.canPickMedia ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(true)}
            {...errorProps(errors, path)}
          >
            {media ? (own?.change ?? m.changeImage) : (own?.choose ?? m.chooseImage)}
          </Button>
        ) : (
          <span className="text-label text-ink-secondary">{m.noMediaRight}</span>
        )}
        {media ? (
          <Button type="button" variant="ghost" onClick={() => onChange(null)}>
            {m.removeImage}
          </Button>
        ) : null}
      </div>
      <FieldError errors={errors} path={path} />
      {media ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-alt`}>{m.imageAlt}</Label>
          <Input
            id={`${id}-alt`}
            value={media.alt}
            maxLength={300}
            onChange={(event) => onChange({ ...media, alt: event.target.value })}
            {...errorProps(errors, `${path}.alt`, `${id}-alt-help`)}
          />
          <p id={`${id}-alt-help`} className="text-label text-ink-secondary">
            {m.imageAltHelp}
          </p>
          <FieldError errors={errors} path={`${path}.alt`} />
        </div>
      ) : null}
      {open
        ? // în afara formularului paginii: selectorul are propriul formular de căutare
          adminPortal(
            <MediaPicker
              open
              mode="single"
              initialSelectedIds={media ? [media.mediaId] : []}
              onClose={() => setOpen(false)}
              onConfirm={(ids) => void pick(ids)}
            />,
          )
        : null}
    </fieldset>
  );
}
