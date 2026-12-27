import { getMessages } from "@/messages";
import salPictogram from "./legal-assets/anpc-sal.png";

const m = getMessages().storefront.footer;

/**
 * Pictograma SAL oficială (Ordinul ANPC 449/2022, modificat prin 270/2026): fișierul descărcat de pe anpc.ro, neschimbat
 * și nedeformat, la mărimea lui (201 × 50 px), într-o zonă de 250 × 50 px. De aceea nu trece prin `next/image`. Aceeași
 * componentă în subsolul fiecărei teme. O adresă care nu e web nu produce legătură.
 */
export function SalPictogram({ href }: { href: string }) {
  if (!/^https?:\/\//.test(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-12.5 w-62.5 max-w-full items-center rounded-sm lg:justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      data-sal-pictogram
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- fișierul oficial nu se recomprimă */}
      <img
        src={salPictogram.src}
        width={salPictogram.width}
        height={salPictogram.height}
        alt={m.sal}
        className="h-auto max-w-full"
      />
    </a>
  );
}
