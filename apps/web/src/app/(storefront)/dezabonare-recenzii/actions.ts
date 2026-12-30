"use server";

import { redirect } from "next/navigation";
import { loadEnv } from "@ecom/config";
import { applyUnsubscribe } from "@ecom/core";
import { getDb } from "@ecom/db";

/**
 * Dezabonarea de la cererile de recenzie (Faza 17b): un POST dintr-un formular. Funcționează ÎNTOTDEAUNA, indiferent de flag-ul
 * `reviews` (decizia utilizatorului, 2026-12-09). Deschiderea linkului (GET) doar arată pagina cu butonul.
 */
export async function unsubscribeReviewsAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").slice(0, 200);
  const outcome = await applyUnsubscribe(getDb(), loadEnv().APP_KEY, token, new Date());
  redirect(
    `/dezabonare-recenzii/${encodeURIComponent(token)}?s=${outcome === "done" ? "gata" : "invalid"}`,
  );
}
