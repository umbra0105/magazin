import { draftMode } from "next/headers";
import { can } from "@ecom/core";
import { storeButtonVariants } from "@ecom/ui";
import { EDITOR_BY_ADDRESS_PATH, STORE_EDITING_PATH } from "@/lib/editor-paths";
import { getEditorPreview } from "@/lib/editor-preview";
import { getCurrentSubject } from "@/lib/session";
import { getMessages } from "@/messages";

/**
 * «Editează pagina», în magazin, pentru personalul cu drept de conținut. Totul se randează pe server: fără niciun script.
 * La vizitatori `draftMode()` e oprit (și în paginile din cache), deci nu se citesc nici cookie-uri, nici sesiunea și nu
 * apare nimic. Adresa paginii o ia rezolvatorul din antetul Referer (aceeași origine), corect și după navigarea din client.
 */
export async function StaffEditLink() {
  if (!(await draftMode()).isEnabled) return null;
  // în cadrul editorului butonul ar fi de prisos
  if (await getEditorPreview()) return null;
  const subject = await getCurrentSubject();
  if (!subject || !can(subject, "content.write")) return null;
  const m = getMessages().admin.siteEditor.store;
  return (
    <aside
      aria-label={m.label}
      data-staff-edit
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-card bg-card p-2 shadow-popover"
    >
      <a href={EDITOR_BY_ADDRESS_PATH} className={storeButtonVariants({ variant: "primary" })}>
        {m.edit}
      </a>
      <a
        href={`${STORE_EDITING_PATH}?iesire=1`}
        className={storeButtonVariants({ variant: "secondary" })}
      >
        {m.leave}
      </a>
    </aside>
  );
}
