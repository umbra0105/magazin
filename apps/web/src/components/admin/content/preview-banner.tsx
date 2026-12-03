import Link from "next/link";
import type { ReactNode } from "react";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.preview;

/**
 * Banda de deasupra previzualizării (docs/17 §4, 6b): pe suprafața adminului, în fluxul paginii (nu lipicioasă, deci nu
 * acoperă nimic). `data-preview-banner` îi dă tema sistemului fără să schimbe `color-scheme` al vitrinei de dedesubt.
 */
export function PreviewFrameBanner({
  title,
  about,
  back,
  children,
}: {
  title: string;
  about: string;
  back: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <aside
      data-surface="admin"
      data-preview-banner
      aria-label={title}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-tone-warning-bg px-4 py-3 font-sans text-body text-tone-warning-fg print:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold">{title}</p>
        <p>{about}</p>
        {children}
      </div>
      <Link
        href={back.href}
        className="inline-flex min-h-(--control-h) items-center rounded-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {back.label}
      </Link>
    </aside>
  );
}

/** Banda previzualizării unei pagini de conținut. */
export function PreviewBanner({
  pageId,
  pageName,
  brokenBlocks,
}: {
  pageId: string;
  pageName: string;
  brokenBlocks: number;
}) {
  return (
    <PreviewFrameBanner
      title={m.title}
      about={m.about(pageName)}
      back={{ href: `/admin/continut/pagini/${pageId}`, label: m.back }}
    >
      {brokenBlocks > 0 ? <p data-preview-broken>{m.broken(brokenBlocks)}</p> : null}
    </PreviewFrameBanner>
  );
}
