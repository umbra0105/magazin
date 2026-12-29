import { THEME_INIT_SCRIPT } from "@/lib/theme-choice";

/**
 * Aplică tema și starea barei laterale salvate înainte de primul paint (fără flash); vezi lib/theme-choice.ts. Script
 * constant din cod (nimic din bază), cu nonce-ul politicii de conținut; browserul ascunde nonce-ul din DOM, de aceea fără
 * avertisment la hidratare.
 */
export function ThemeInitScript({ nonce }: { nonce: string | undefined }) {
  return (
    <script
      nonce={nonce}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  );
}
