import { AnnouncementBar } from "@ecom/ui";
import type { AnnouncementTone, PublicBanner } from "@ecom/core";
import { getMessages } from "@/messages";
import { ShownUntil } from "./shown-until";

const m = getMessages().storefront;

export interface ChromeAnnouncement {
  text: string;
  href: string;
  tone: AnnouncementTone;
  /** Doar la un banner programat cu sfârșit: momentul de la care se arată `fallback`. */
  until?: number;
  fallback?: ChromeAnnouncement | null;
}

/** Un banner de anunț activ trece peste anunțul permanent din setări; fără banner, anunțul din setări neschimbat. */
export function chromeAnnouncement(
  permanent: ChromeAnnouncement | null,
  banner: PublicBanner | null,
): ChromeAnnouncement | null {
  if (!banner?.text) return permanent;
  return {
    text: banner.text,
    href: banner.href ?? "",
    tone: banner.tone,
    ...(banner.endsAt !== null && { until: banner.endsAt, fallback: permanent }),
  };
}

const bar = (announcement: ChromeAnnouncement) => (
  <AnnouncementBar
    label={m.announcementLabel}
    text={announcement.text}
    href={announcement.href || undefined}
    tone={announcement.tone}
  />
);

export function AnnouncementSlot({ announcement }: { announcement: ChromeAnnouncement | null }) {
  if (!announcement) return null;
  if (announcement.until === undefined) return bar(announcement);
  return (
    <ShownUntil
      until={announcement.until}
      fallback={announcement.fallback ? bar(announcement.fallback) : null}
    >
      {bar(announcement)}
    </ShownUntil>
  );
}
