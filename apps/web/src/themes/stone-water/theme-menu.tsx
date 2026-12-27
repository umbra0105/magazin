"use client";

import { Menu } from "lucide-react";
import { useState, type CSSProperties } from "react";
import type { PublicMenuItem } from "@ecom/core";
import { NavSheet } from "@ecom/ui";
import { extraLinkProps } from "@/components/storefront/extra-link-props";

interface Named {
  label: string;
  href: string;
}

/** Meniul de pe ecranele înguste: întâi legăturile din «Meniul de sus», apoi magazinul și contul. */
export function ThemeMenu({
  openLabel,
  closeLabel,
  title,
  links,
  categories,
  shop,
  extra,
  phone,
  cta,
}: {
  openLabel: string;
  closeLabel: string;
  title: string;
  links: readonly PublicMenuItem[];
  categories: readonly { id: string; name: string; href: string }[];
  shop: Named;
  extra: readonly Named[];
  phone: Named | null;
  cta: Named | null;
}) {
  const [open, setOpen] = useState(false);
  const order = (index: number) => ({ "--i": index }) as CSSProperties;
  return (
    <>
      <button
        type="button"
        className="th-icon th-menu-button"
        aria-label={openLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Menu aria-hidden="true" />
      </button>
      <NavSheet open={open} onClose={() => setOpen(false)} title={title} closeLabel={closeLabel}>
        <nav
          aria-label={title}
          className="th-menu"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
        >
          <ul className="th-menu-main">
            {links.map((link, index) => (
              <li key={link.id} style={order(index)}>
                <a {...extraLinkProps(link)}>{link.label}</a>
              </li>
            ))}
          </ul>
          <ul className="th-menu-more">
            <li>
              <a href={shop.href}>{shop.label}</a>
            </li>
            {categories.map((category) => (
              <li key={category.id}>
                <a href={category.href}>{category.name}</a>
              </li>
            ))}
            {extra.map((entry) => (
              <li key={entry.href}>
                <a href={entry.href}>{entry.label}</a>
              </li>
            ))}
          </ul>
          {phone || cta ? (
            <p className="th-menu-end">
              {cta ? (
                <a href={cta.href} className="sec-button">
                  <span>{cta.label}</span>
                </a>
              ) : null}
              {phone ? <a href={phone.href}>{phone.label}</a> : null}
            </p>
          ) : null}
        </nav>
      </NavSheet>
    </>
  );
}
