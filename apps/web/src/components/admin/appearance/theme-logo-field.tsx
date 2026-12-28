"use client";

import { useState } from "react";
import { Button, cn } from "@ecom/ui";
import { getMediaStatuses } from "@/app/(admin)/admin/media/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { MediaPicker } from "@/components/admin/media/media-picker";
import { getMessages } from "@/messages";

const m = getMessages().admin.appearance.theme;

/** Un logo al temei, ales din biblioteca media; se salvează doar identificatorul fișierului. */
export function ThemeLogoField({
  label,
  mediaId,
  thumbs,
  canPick,
  dark,
  onChange,
}: {
  label: string;
  mediaId: string | null;
  thumbs: Readonly<Record<string, string>>;
  canPick: boolean;
  /** Miniatura pe fond închis, pentru logo-ul deschis la culoare. */
  dark: boolean;
  onChange: (mediaId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const thumb = mediaId ? (picked[mediaId] ?? thumbs[mediaId]) : undefined;

  const pick = async (ids: string[]) => {
    setOpen(false);
    const next = ids[0];
    if (!next) return;
    onChange(next);
    try {
      const result = await getMediaStatuses([next]);
      const url = result.ok ? result.items[0]?.thumb?.url : undefined;
      if (url) setPicked((current) => ({ ...current, [next]: url }));
    } catch {
      // miniatura e opțională
    }
  };

  return (
    <fieldset className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3" data-theme-logo>
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="text-label text-ink-secondary">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- miniatură din biblioteca media, deja redimensionată
          <img
            src={thumb}
            alt=""
            className={cn(
              "h-12 w-40 rounded-md object-contain p-1",
              dark ? "bg-ink" : "bg-surface-page",
            )}
          />
        ) : (
          <span className="text-label text-ink-secondary">{mediaId ? mediaId : m.noLogo}</span>
        )}
        {canPick ? (
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            {m.chooseLogo}
            <span className="sr-only">: {label}</span>
          </Button>
        ) : (
          <span className="text-label text-ink-secondary">{m.noMediaRight}</span>
        )}
        {mediaId && canPick ? (
          <Button type="button" variant="ghost" onClick={() => onChange(null)}>
            {m.removeLogo}
            <span className="sr-only">: {label}</span>
          </Button>
        ) : null}
      </div>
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
