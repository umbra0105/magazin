"use client";

import { useEffect } from "react";
import { STORE_EDITING_PATH } from "@/lib/editor-paths";

/** Cine deschide editorul vede apoi în magazin butonul «Editează pagina» (cât ține sesiunea browserului). */
export function EnableStoreEditing() {
  useEffect(() => {
    // fără el editorul merge la fel; lipsește doar butonul din magazin
    void fetch(STORE_EDITING_PATH, { method: "POST" }).catch(() => undefined);
  }, []);
  return null;
}
