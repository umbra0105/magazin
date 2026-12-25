"use client";

import { Phone } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { storeButtonVariants } from "@ecom/ui";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().showcase.chrome;

/** Paginile unde bara ar acoperi cumpărarea, contul sau formularul. */
const WITHOUT_DOCK = /^\/(cos|checkout|comanda|produs|cont|contact|plata-demo|oferta)(\/|$)/;

/** Atingerea scurtă trebuie văzută: butonul păstrează umplerea o clipă după ce degetul s-a ridicat. */
const PRESS_MS = 450;

/**
 * Bara fixă de jos, pe telefon: «Sună» (doar cu telefon în setări) și «Cere o ofertă». Lipsește pe paginile de cumpărare și
 * cât formularul e pe ecran; bannerul de cookie-uri și câmpul în care se scrie o ascund din `kit.css`.
 */
export function KitDock({
  tel,
  quoteHref,
  quoteLabel,
}: {
  tel: string | null;
  quoteHref: string;
  quoteLabel: string;
}) {
  const pathname = usePathname();
  const [formInView, setFormInView] = useState(false);
  const hidden = WITHOUT_DOCK.test(pathname ?? "/");

  useEffect(() => {
    setFormInView(false);
    const form = document.querySelector("[data-quote-form]");
    if (!form) return;
    const observer = new IntersectionObserver(([entry]) =>
      setFormInView(entry?.isIntersecting ?? false),
    );
    observer.observe(form);
    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    const press = (event: PointerEvent) => {
      const button = (event.target as Element).closest?.(".rounded-button");
      if (!button) return;
      button.setAttribute("data-pressed", "");
      window.setTimeout(() => button.removeAttribute("data-pressed"), PRESS_MS);
    };
    document.addEventListener("pointerdown", press, { passive: true });
    return () => document.removeEventListener("pointerdown", press);
  }, []);

  if (hidden || formInView) return null;
  return (
    <nav aria-label={m.dock} data-kit-dock>
      {tel ? (
        <a href={tel} className={storeButtonVariants({ variant: "secondary", size: "md" })}>
          <Phone aria-hidden="true" className="size-5" />
          {m.call}
        </a>
      ) : null}
      <a href={quoteHref} className={storeButtonVariants({ size: "md" })}>
        {quoteLabel || m.quote}
      </a>
    </nav>
  );
}
