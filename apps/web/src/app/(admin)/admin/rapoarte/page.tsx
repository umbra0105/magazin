import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-page";

export const dynamic = "force-dynamic";

/** «Rapoarte» nu are un ecran propriu: duce la primul raport (cerând `reports.read`; fără el, pagina de acces interzis). */
export default async function ReportsIndexPage() {
  await requireAdmin({ permission: "reports.read" });
  redirect("/admin/rapoarte/vanzari");
}
