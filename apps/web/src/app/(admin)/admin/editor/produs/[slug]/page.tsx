import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-page";
import { getProductService } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/** Legătura din editorul de pe pagină spre produsul apăsat: pagina știe doar adresa din magazin. */
export default async function EditorProductLink({ params }: { params: Promise<{ slug: string }> }) {
  const subject = await requireAdmin({ permission: "products.read" });
  const { slug } = await params;
  const id = await getProductService().findIdBySlug(subject, decodeURIComponent(slug));
  redirect(id ? `/admin/produse/${id}` : "/admin/produse");
}
