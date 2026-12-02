import { redirect } from "next/navigation";
import { can } from "@ecom/core";
import { requireAdmin } from "@/lib/admin-page";

/** Adresa grupului «Conținut» duce la primul lui ecran permis (un rol de suport vede doar mesajele de contact). */
export default async function ContentGroupPage() {
  const subject = await requireAdmin();
  if (!can(subject, "content.read") && can(subject, "contact.read")) {
    redirect("/admin/continut/mesaje");
  }
  await requireAdmin({ permission: "content.read" });
  redirect("/admin/continut/pagini");
}
