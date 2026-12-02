import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-page";

/** Adresa grupului «Conținut» duce la primul lui ecran. */
export default async function ContentGroupPage() {
  await requireAdmin({ permission: "content.read" });
  redirect("/admin/continut/pagini");
}
