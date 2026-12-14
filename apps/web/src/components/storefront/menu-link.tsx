import Link from "@/components/store-link";
import type { ReactNode } from "react";

/** O legătură scrisă de administrator (meniu sau buton de bloc), cu adresa deja verificată pe server. */
export interface EditorLink {
  href: string;
  external: boolean;
  openInNewTab?: boolean;
}

/**
 * Legăturile din admin: cele interne sunt navigare obișnuită, cele externe sunt `<a>` cu `rel="noopener noreferrer"`;
 * «în filă nouă» pune și el `rel`, ca pagina deschisă să nu poată controla fila magazinului.
 */
export function ContentLink({
  link,
  className,
  children,
}: {
  link: EditorLink;
  className?: string;
  children: ReactNode;
}) {
  const newTab = link.openInNewTab ? { target: "_blank" as const, rel: "noopener noreferrer" } : {};
  if (link.external) {
    return (
      <a href={link.href} className={className} rel="noopener noreferrer" {...newTab}>
        {children}
      </a>
    );
  }
  return (
    <Link href={link.href} className={className} {...newTab}>
      {children}
    </Link>
  );
}
