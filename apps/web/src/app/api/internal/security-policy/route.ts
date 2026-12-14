import { NextResponse } from "next/server";
import { readSecurityPolicy } from "@/lib/security-policy";
import { fallbackPolicyConfig } from "@/lib/security-policy-probe";

// Depinde de setări și integrări: niciodată din cache (o citește middleware-ul).
export const dynamic = "force-dynamic";

/**
 * Sursele politicii de conținut și HSTS, pentru middleware (care rulează pe Edge și nu are acces la baza de date). Public
 * și fără date sensibile: doar origini și valoarea antetului, adică exact ce se vede oricum în antetele paginilor.
 */
export async function GET() {
  const config = await readSecurityPolicy().catch(() => fallbackPolicyConfig());
  return NextResponse.json(config, { headers: { "Cache-Control": "no-store" } });
}
