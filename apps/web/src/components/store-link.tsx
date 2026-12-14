import NextLink from "next/link";
import type { ComponentProps } from "react";
import { isSensitiveHref } from "@/lib/sensitive-path";

type Props = ComponentProps<typeof NextLink>;

/** `{ pathname, query, hash }` → adresă. */
function toUrl(href: Exclude<Props["href"], string>): string {
  const query = new URLSearchParams();
  if (typeof href.query === "string") {
    for (const [key, value] of new URLSearchParams(href.query)) query.append(key, value);
  } else {
    for (const [key, value] of Object.entries(href.query ?? {})) {
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item !== undefined && item !== null) query.append(key, String(item));
      }
    }
  }
  const search = query.toString();
  return `${href.pathname ?? ""}${search ? `?${search}` : ""}${href.hash ?? ""}`;
}

/**
 * Legătura vitrinei (Faza 18a): `next/link`, dar spre paginile sensibile un `<a>` obișnuit, deci pagina se încarcă din nou și
 * își primește politica de conținut strictă. În afara adminului se folosește doar ea (test de arhitectură).
 */
export default function StoreLink({
  href,
  prefetch,
  replace,
  scroll,
  shallow,
  passHref,
  legacyBehavior,
  locale,
  onNavigate,
  ...anchor
}: Props) {
  if (isSensitiveHref(href)) {
    return <a href={typeof href === "string" ? href : toUrl(href)} {...anchor} />;
  }
  return (
    <NextLink
      href={href}
      prefetch={prefetch}
      replace={replace}
      scroll={scroll}
      shallow={shallow}
      passHref={passHref}
      legacyBehavior={legacyBehavior}
      locale={locale}
      onNavigate={onNavigate}
      {...anchor}
    />
  );
}
