import { applyFilter, hasAnyExtension } from "@ecom/extensions";

/** Câmpurile cadrului vitrinei pe care le ating filtrele de prezentare (Faza 19): doar texte afișate. */
interface Presentable {
  tagline: string;
  announcement: { text: string; fallback?: { text: string } | null } | null;
}

function filterText(name: "storefront.tagline" | "storefront.announcement", text: string): string {
  return applyFilter(name, { text }).text;
}

/**
 * Filtrele extensiilor pentru cadrul vitrinei: sloganul din subsol și textul barei de anunț (și al celui de rezervă). Fără
 * extensii întoarce exact același obiect. O valoare invalidă, o eroare sau o depășire de timp lasă textul original.
 */
export function applyChromeFilters<T extends Presentable>(chrome: T): T {
  if (!hasAnyExtension()) return chrome;
  const tagline = chrome.tagline
    ? filterText("storefront.tagline", chrome.tagline)
    : chrome.tagline;
  const announcement = chrome.announcement
    ? {
        ...chrome.announcement,
        text: filterText("storefront.announcement", chrome.announcement.text),
        ...(chrome.announcement.fallback
          ? {
              fallback: {
                ...chrome.announcement.fallback,
                text: filterText("storefront.announcement", chrome.announcement.fallback.text),
              },
            }
          : {}),
      }
    : null;
  return { ...chrome, tagline, announcement };
}
