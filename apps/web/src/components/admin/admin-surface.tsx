import type { CSSProperties, ReactNode } from "react";

/**
 * Suprafața adminului (docs/17): `data-surface="admin"` activează fișierul de tokeni al adminului (mărimi, Inter fix, temă
 * deschisă și închisă). Culorile și colțurile vin din magazin, puse inline (`themeStyle`, vezi `lib/admin-theme.ts`). O folosesc
 * cadrul adminului, paginile de autentificare și instalarea; fără `themeStyle` rămân valorile de rezervă din tokeni.
 */
export function AdminSurface({
  themeStyle,
  children,
}: {
  themeStyle?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      data-surface="admin"
      {...(themeStyle && { style: themeStyle })}
      className="min-h-dvh bg-surface-page font-sans text-body text-ink"
    >
      {children}
    </div>
  );
}
