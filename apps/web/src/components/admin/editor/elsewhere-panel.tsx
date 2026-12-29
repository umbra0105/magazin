import { ExternalLink } from "lucide-react";
import { getMessages } from "@/messages";
import type { Elsewhere } from "./protocol";

const m = getMessages().admin.siteEditor.elsewhere;

interface Target {
  text: string;
  links: readonly { href: string; label: string }[];
}

/** Ce nu se schimbă în pagină spune de unde se schimbă, cu legătură. */
export function elsewhereTarget(elsewhere: Elsewhere): Target {
  switch (elsewhere.kind) {
    case "product":
      return {
        text: m.product,
        links: [
          {
            href: `/admin/editor/produs/${encodeURIComponent(elsewhere.slug)}`,
            label: m.productLink,
          },
        ],
      };
    case "works":
      return { text: m.works, links: [{ href: "/admin/continut/lucrari", label: m.worksLink }] };
    case "categories":
      return {
        text: m.categories,
        links: [{ href: "/admin/produse/categorii", label: m.categoriesLink }],
      };
    case "brands":
      return { text: m.brands, links: [{ href: "/admin/produse/branduri", label: m.brandsLink }] };
    case "blog":
      return { text: m.blog, links: [{ href: "/admin/continut/blog", label: m.blogLink }] };
    case "header":
      return {
        text: m.header,
        links: [
          { href: "/admin/editor/magazin", label: m.storeLink },
          { href: "/admin/continut/meniuri", label: m.menusLink },
          { href: "/admin/setari/aspect", label: m.appearanceLink },
        ],
      };
    case "footer":
      return {
        text: m.footer,
        links: [
          { href: "/admin/editor/magazin", label: m.storeLink },
          { href: "/admin/setari/firma", label: m.companyLink },
          { href: "/admin/continut/meniuri", label: m.menusLink },
          { href: "/admin/continut/pagini-legale", label: m.legalLink },
        ],
      };
    case "banners":
      return {
        text: m.banners,
        links: [{ href: "/admin/continut/bannere", label: m.bannersLink }],
      };
    case "contact":
      return { text: m.contact, links: [{ href: "/admin/setari/firma", label: m.companyLink }] };
  }
}

export function ElsewherePanel({ elsewhere }: { elsewhere: Elsewhere }) {
  const target = elsewhereTarget(elsewhere);
  return (
    <div
      data-elsewhere={elsewhere.kind}
      className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3"
    >
      <p className="text-label text-ink-secondary">{m.title}</p>
      <p className="text-body">{target.text}</p>
      <ul className="flex flex-col items-start">
        {target.links.map((link) => (
          <li key={link.href}>
            {/* în filă nouă: editorul rămâne deschis, cu ce ai început */}
            <a
              href={link.href}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center gap-2 rounded-sm text-body text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {link.label}
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
