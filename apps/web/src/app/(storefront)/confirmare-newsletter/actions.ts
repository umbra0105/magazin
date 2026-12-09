"use server";

import { redirect } from "next/navigation";
import { getNewsletterService } from "@/lib/newsletter";

/**
 * Confirmarea abonării (Faza 17c): un POST dintr-un formular, NU o deschidere de link. Deschiderea linkului din email (GET) doar
 * arată pagina cu butonul, ca scanerele de linkuri ale furnizorilor de email să nu confirme abonări în numele nimănui.
 */
export async function confirmNewsletterAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").slice(0, 200);
  const result = await getNewsletterService().confirmSubscription(token);
  const state =
    result.outcome === "confirmed"
      ? "confirmat"
      : result.outcome === "already"
        ? "deja"
        : result.outcome === "expired"
          ? "expirat"
          : result.outcome === "unavailable"
            ? "indisponibil"
            : "invalid";
  redirect(`/newsletter-rezultat?a=confirmare&s=${state}`);
}
