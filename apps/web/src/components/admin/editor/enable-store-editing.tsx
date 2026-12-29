"use client";

import { useEffect } from "react";

/** Cine deschide editorul vede apoi în magazin butonul «Editează pagina» (cât ține sesiunea browserului). */
export function EnableStoreEditing() {
  useEffect(() => {
    // fără el editorul merge la fel; lipsește doar butonul din magazin
    void fetch("/api/admin/magazin-editare", { method: "POST" }).catch(() => undefined);
  }, []);
  return null;
}
