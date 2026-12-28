"use client";

import { cn } from "@ecom/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { detailCrumbLabel, legalCrumbLabel } from "@/lib/admin-crumbs";
import { ADMIN_NAV, breadcrumbsFor } from "@/lib/admin-nav";
import { getMessages } from "@/messages";
import { useCrumbLabels } from "./crumb-labels";

const m = getMessages().admin;

const MENU_SCREENS = new Set(
  ADMIN_NAV.flatMap((entry) => [entry.href, ...(entry.children ?? []).map((item) => item.href)]),
);

/** Calculată în browser din `usePathname()`: layout-ul nu se re-randează la navigarea între pagini. */
export function Breadcrumbs({
  sections,
}: {
  /** Intrările vizibile: miga de grup duce la primul ecran permis. */
  sections: readonly { id: string; href: string }[];
}) {
  const pathname = usePathname();
  const labels = useCrumbLabels();
  const crumbs = breadcrumbsFor(
    pathname,
    (id) => m.nav[id],
    m.home,
    undefined,
    (section, raw, previous, href) => {
      // «Contul meu» nu e în meniul lateral
      if (href === "/admin/contul-meu") return m.twoFactor.title;
      // /admin/jurnal/<id>: «Detalii», nu id-ul rândului
      if (section === "audit") return m.journal.details;
      // detaliile din «Comenzi»: numărul comenzii/ofertei sau numele șablonului (înregistrat de pagină), nu id-ul intern
      const detail = detailCrumbLabel(section, raw, previous, href, labels, m.orders.crumbs);
      if (detail !== null) return detail;
      // /admin/produse/stoc/<id variantă>: eticheta «Istoric», nu id-ul tehnic (secțiunea e id-ul elementului din grup)
      if (section === "inventory") return m.inventory.history.breadcrumb;
      // /admin/continut/pagini/<id>: titlul paginii (înregistrat de editor), nu id-ul tehnic
      if (section === "contentPages") {
        if (previous !== null) return null;
        return raw === "nou" ? m.content.crumbs.newPage : (labels[href] ?? m.content.crumbs.page);
      }
      // /admin/continut/blog/{nou,categorii,<id>}
      if (section === "contentBlog") {
        if (previous !== null) return null;
        if (raw === "nou") return m.blog.create.title;
        if (raw === "categorii") return m.blog.categoriesTitle;
        return labels[href] ?? m.blog.crumb;
      }
      // /admin/continut/lucrari/{nou,tipuri,<id>}
      if (section === "contentPortfolio") {
        if (previous !== null) return null;
        if (raw === "nou") return m.portfolio.create.title;
        if (raw === "tipuri") return m.portfolio.type.title;
        return labels[href] ?? m.portfolio.crumb;
      }
      // /admin/continut/pagini-legale/<tip>[/<id>]: numele paginii, apoi «Versiunea N»
      if (section === "contentLegal") {
        return legalCrumbLabel(raw, previous, href, labels, m.legal.history);
      }
      // /admin/continut/mesaje/<id>: etichetă generică (subiectul e dată personală)
      if (section === "contentContact") return previous === null ? m.contact.crumb : null;
      // /admin/continut/intrebari-frecvente/{nou,<id>}
      if (section === "contentFaq") {
        if (previous !== null) return null;
        return raw === "nou" ? m.faq.editor.createTitle : (labels[href] ?? m.faq.crumb);
      }
      // /admin/continut/bannere/<id>: numele bannerului
      if (section === "contentBanners") {
        if (previous !== null) return null;
        return raw === "nou" ? m.banners.form.createTitle : (labels[href] ?? m.banners.crumb);
      }
      // /admin/produse/colectii/<id>: numele colecției (înregistrat de pagină)
      if (section === "collections") {
        if (previous !== null) return null;
        return raw === "nou"
          ? m.collections.form.createTitle
          : (labels[href] ?? m.collections.crumb);
      }
      // /admin/setari/roluri/{nou,<id>}: numele rolului (înregistrat de pagină), nu id-ul tehnic
      if (section === "roles") {
        if (previous !== null) return null;
        return raw === "nou" ? m.roles.editor.newTitle : (labels[href] ?? m.roles.crumb);
      }
      // /admin/marketing/reduceri/{nou,generator,<id>}: titlul paginii sau numele reducerii (înregistrat de pagină)
      if (section === "discounts") {
        if (previous !== null) return null;
        if (raw === "nou") return m.discounts.form.createTitle;
        if (raw === "generator") return m.discounts.form.generateTitle;
        return labels[href] ?? m.discounts.crumb;
      }
      // /admin/marketing/recenzii/{setari,<id>}: etichete generice (recenzia poartă text de client, nu se pune în firul de navigare)
      if (section === "reviews") {
        if (previous !== null) return null;
        return raw === "setari" ? m.reviews.settings.crumb : m.reviews.crumb;
      }
      // /admin/marketing/abonati/setari: etichetă generică (adresele abonaților nu intră în firul de navigare)
      if (section === "subscribers") {
        if (previous !== null) return null;
        return raw === "setari" ? m.marketing.settings.crumb : m.marketing.crumb;
      }
      if (section === "abandonedCart")
        return previous === null ? m.marketing.abandonedCart.crumb : null;
      if (section === "analytics") return previous === null ? m.analytics.crumb : null;
      if (section === "seoAudit") return previous === null ? m.seoAudit.crumb : null;
      // /admin/marketing/feed-merchant/{excluse,categorii,avertizari,setari}: etichetă pe vedere
      if (section === "merchantFeed") {
        if (previous !== null) return null;
        if (raw === "setari") return m.feed.settings.crumb;
        if (raw === "excluse") return m.feed.crumbs.excluded;
        if (raw === "categorii") return m.feed.crumbs.categories;
        if (raw === "avertizari") return m.feed.crumbs.warnings;
        return m.feed.crumb;
      }
      if (section !== "allProducts") return null;
      // /admin/produse/import/istoric și /admin/produse/import/istoric/<id>
      if (raw === "istoric" && previous === "import") return m.productImport.history.title;
      if (previous === "istoric") return m.productImport.history.detail.breadcrumb;
      // /admin/produse/nou și /admin/produse/<id>: etichete, nu cuvântul „nou” sau id-ul tehnic
      if (raw === "import") return m.productImport.title;
      return raw === "nou" ? m.products.editor.createTitle : m.products.editor.breadcrumbEdit;
    },
    getMessages().states.notFound.crumb,
    (id) => sections.find((section) => section.id === id)?.href,
  );
  if (crumbs.length === 0) return null;
  // pe telefon (sub `md`) titlul stă imediat sub bara de sus: ecranele din meniu n-au firimituri (secțiunea se vede în bara de
  // jos), iar paginile de detaliu păstrează doar legătura «înapoi» spre părinte
  const parent = crumbs.length > 2 && !MENU_SCREENS.has(pathname) ? crumbs.length - 2 : -1;
  return (
    <nav
      aria-label={m.breadcrumbLabel}
      className={cn("min-w-0 px-4 pt-3 lg:px-6", parent < 0 && "max-md:hidden")}
    >
      <ol className="flex min-w-0 items-center gap-1 text-body">
        {crumbs.map((crumb, index) => (
          <li
            key={`${index}-${crumb.label}`}
            className={cn("flex min-w-0 items-center gap-1", index !== parent && "max-md:hidden")}
          >
            {index > 0 ? (
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-ink-secondary max-md:hidden"
              />
            ) : null}
            {index === parent ? (
              <ChevronLeft
                aria-hidden="true"
                className="size-4 shrink-0 text-ink-secondary md:hidden"
              />
            ) : null}
            {crumb.href ? (
              <Link
                href={crumb.href}
                className="truncate rounded text-ink-secondary transition-colors duration-(--motion) hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate font-medium text-ink">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
