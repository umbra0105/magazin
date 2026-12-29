import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { editorTarget } from "@/lib/editor-target";

export const dynamic = "force-dynamic";

/** «Editează pagina» din magazin: adresa de pe care s-a venit (Referer, aceeași origine) devine pagina din editor. */
export default async function EditorByAddress() {
  const subject = await requireAdmin({ permission: "content.read" });
  const list = await headers();
  redirect(editorTarget(list.get("referer"), await getPageService().list(subject)));
}
