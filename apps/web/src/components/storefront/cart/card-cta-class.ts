import { cn, storeButtonVariants } from "@ecom/ui";

/**
 * Stilul acțiunii de pe cardul de produs, peste butoanele vitrinei (forma din preset, culorile din tokeni): pe toată lățimea
 * zonei, cel puțin 48 px, cu textul pe două rânduri pe cardurile înguste. Cât butonul e dezactivat (adăugare în curs), clicul
 * rămâne pe el: altfel ar trece la legătura care acoperă cardul și ar deschide pagina produsului.
 */
export function cardCtaClass(variant: "primary" | "secondary"): string {
  return cn(
    storeButtonVariants({ variant }),
    "h-auto min-h-12 w-full whitespace-normal px-3 py-2 text-center text-sm leading-tight disabled:pointer-events-auto",
  );
}
