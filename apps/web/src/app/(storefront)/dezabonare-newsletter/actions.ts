"use server";

import { redirect } from "next/navigation";
import { getNewsletterService } from "@/lib/newsletter";

/**
 * Dezabonarea de la newsletter (Faza 17c): un POST dintr-un formular. Funcționează ÎNTOTDEAUNA, indiferent de flag-uri sau
 * setări. Deschiderea linkului (GET) doar arată pagina cu butonul.
 */
export async function unsubscribeNewsletterAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").slice(0, 200);
  const outcome = await getNewsletterService().unsubscribe(token);
  redirect(`/newsletter-rezultat?a=dezabonare&s=${outcome === "done" ? "gata" : "invalid"}`);
}
