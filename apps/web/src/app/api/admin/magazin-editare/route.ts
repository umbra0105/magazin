import { draftMode } from "next/headers";
import { NextResponse } from "next/server";
import { loadEnv } from "@ecom/config";
import { can, isSameOriginRequest } from "@ecom/core";
import { safeNextPath } from "@/lib/route-guard";
import { getCurrentSubject } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Modul de editare din magazin (mini-faza `editor-pagini`): personalul cu drept de conținut primește cookie-ul `draftMode()`,
 * iar paginile magazinului i se randează la cerere, cu butonul «Editează pagina». Vizitatorii nu trec pe aici și primesc
 * aceleași pagini din cache. Cookie-ul singur nu dă nimic: butonul verifică permisiunea la fiecare afișare, iar ciornele nu
 * apar în magazin.
 */
async function allowed(): Promise<boolean> {
  const subject = await getCurrentSubject();
  return subject !== null && can(subject, "content.write");
}

const forbidden = () => new NextResponse(null, { status: 403 });

/** Pornește modul (cu `?cale=` trimite apoi în magazin); `?iesire=1` îl oprește. */
export async function GET(request: Request): Promise<Response> {
  if (!(await allowed())) return forbidden();
  const params = new URL(request.url).searchParams;
  const mode = await draftMode();
  if (params.get("iesire") === "1") mode.disable();
  else mode.enable();
  const target = safeNextPath(params.get("cale")) ?? "/";
  // adresă relativă: originea e cea văzută de browser, nu cea a procesului din spatele proxy-ului
  return new NextResponse(null, { status: 303, headers: { Location: target } });
}

/** Pornire în fundal, când cineva deschide editorul. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request.headers, loadEnv().APP_URL)) return forbidden();
  if (!(await allowed())) return forbidden();
  (await draftMode()).enable();
  return new NextResponse(null, { status: 204 });
}
