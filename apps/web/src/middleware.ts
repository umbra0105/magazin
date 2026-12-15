import { NextResponse, type NextRequest } from "next/server";
import { REQUEST_ID_HEADER, resolveRequestId } from "@ecom/shared/request-id";
import { buildContentSecurityPolicy } from "@ecom/shared/security-headers";
import { cspClassOf } from "@/lib/csp-routes";
import { resolveSelfOrigin } from "@/lib/internal-origin";
import { PATHNAME_HEADER, guardDecision } from "@/lib/route-guard";
import {
  SECURITY_POLICY_PATH,
  createSecurityPolicyProbe,
  fallbackPolicyConfig,
  type SecurityPolicyConfig,
} from "@/lib/security-policy-probe";
import {
  MAINTENANCE_FLAG_PATH,
  MAINTENANCE_PATH,
  MAINTENANCE_RETRY_AFTER_SECONDS,
  createMaintenanceProbe,
  isMaintenanceExempt,
} from "@/lib/maintenance";
import { hasSessionCookie } from "@/lib/session-cookie";

/** Calea + query, fără parametrii interni Next (`_rsc`) care nu fac parte din adresa vizibilă. */
function pathWithoutInternalParams(url: URL): string {
  const params = new URLSearchParams(url.search);
  params.delete("_rsc");
  const query = params.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

/** Antetele pe care Next le citește ca să pună nonce-ul în scripturi: nu vin niciodată de la client. */
const CLIENT_SECURITY_HEADERS = [
  "content-security-policy",
  "content-security-policy-report-only",
  "x-nonce",
];

/** 128 de biți aleatorii, altul la fiecare cerere. */
function createNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export interface MiddlewareDeps {
  isInMaintenance: (origin: string) => Promise<boolean>;
  /** Sursele politicii de conținut și HSTS; fără ea, politica cea mai strânsă (teste). */
  securityPolicy?: (origin: string) => Promise<SecurityPolicyConfig>;
}

/**
 * Antetele de securitate ale unei pagini (Faza 18a): pune în cererea spre randare nonce-ul (sau scoate ce a trimis
 * clientul) și întoarce ce trebuie scris pe răspuns. `null` pentru rutele care nu sunt pagini.
 */
async function pageSecurity(
  deps: MiddlewareDeps,
  renderedPath: string,
  origin: string,
  requestHeaders: Headers,
): Promise<((response: NextResponse) => void) | null> {
  for (const name of CLIENT_SECURITY_HEADERS) requestHeaders.delete(name);
  const kind = cspClassOf(renderedPath);
  if (kind === "none") return null;

  const config = await (deps.securityPolicy?.(origin) ?? Promise.resolve(fallbackPolicyConfig()));
  const nonce = kind === "strict" ? createNonce() : null;
  const policy = buildContentSecurityPolicy({
    sources: config.sources,
    nonce,
    development: process.env.NODE_ENV === "development",
  });
  if (nonce) {
    requestHeaders.set("content-security-policy", policy);
    requestHeaders.set("x-nonce", nonce);
  }
  return (response) => {
    response.headers.set("Content-Security-Policy", policy);
    if (config.hsts) response.headers.set("Strict-Transport-Security", config.hsts);
  };
}

/**
 * Fiecărei cereri îi atribuie un requestId (sau îl păstrează pe cel primit) și îl întoarce în
 * răspuns. În plus, protejează `/admin/*`, `/cont/*` și `/api/admin/*` de vizitatorii fără cookie
 * de sesiune și pune antetele de securitate pe pagini. Verificarea reală a sesiunii și a
 * permisiunilor se face pe server (layout, actions).
 */
export function createMiddleware(deps: MiddlewareDeps) {
  return async function middleware(request: NextRequest): Promise<NextResponse> {
    const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
    // Adresa pe care aplicația se cheamă singură (sondele de mai jos): din mediu, nu din cerere (vezi lib/internal-origin.ts).
    const selfOrigin = resolveSelfOrigin(request.nextUrl.origin, process.env);

    const decision = guardDecision({
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      hasSessionCookie: hasSessionCookie(request.headers.get("cookie")),
    });

    // Mentenanță: vizitatorii vitrinei primesc pagina de mentenanță cu 503; adminul, API-ul și fișierele statice rămân accesibile.
    if (decision.action === "next" && !isMaintenanceExempt(request.nextUrl.pathname)) {
      if (await deps.isInMaintenance(selfOrigin)) {
        const target = request.nextUrl.clone();
        target.pathname = MAINTENANCE_PATH;
        target.search = "";
        const forwarded = new Headers(request.headers);
        const secure = await pageSecurity(deps, MAINTENANCE_PATH, selfOrigin, forwarded);
        const blocked = NextResponse.rewrite(target, {
          status: 503,
          headers: { "Retry-After": String(MAINTENANCE_RETRY_AFTER_SECONDS) },
          request: { headers: forwarded },
        });
        secure?.(blocked);
        blocked.headers.set(REQUEST_ID_HEADER, requestId);
        blocked.headers.set("Cache-Control", "no-store");
        return blocked;
      }
    }

    let response: NextResponse;
    if (decision.action === "redirect") {
      const url = request.nextUrl.clone();
      const [path, query] = decision.location.split("?");
      url.pathname = path ?? "/";
      url.search = query ? `?${query}` : "";
      response = NextResponse.redirect(url);
    } else if (decision.action === "unauthorized") {
      response = NextResponse.json(
        { error: { code: "AUTH_UNAUTHENTICATED", message: "Autentificarea este necesară" } },
        { status: 401 },
      );
    } else {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set(REQUEST_ID_HEADER, requestId);
      // Calea cererii pentru layout-uri/pagini (ex. `?next=` la redirectul de autentificare). Antetul
      // vine mereu din middleware: orice valoare trimisă de client e suprascrisă.
      requestHeaders.set(PATHNAME_HEADER, pathWithoutInternalParams(request.nextUrl));
      const secure = await pageSecurity(deps, request.nextUrl.pathname, selfOrigin, requestHeaders);
      response = NextResponse.next({ request: { headers: requestHeaders } });
      secure?.(response);
    }
    response.headers.set(REQUEST_ID_HEADER, requestId);
    // Paginile protejate depind de cookie: nu se pun în cache partajat.
    if (decision.action !== "next") response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
}

/** Citirea flagului de mentenanță printr-o cerere către aplicație (Edge nu are acces la baza de date), cu cache scurt în proces. */
const defaultProbe = createMaintenanceProbe({
  read: async (origin) => {
    const response = await fetch(`${origin}${MAINTENANCE_FLAG_PATH}`, { cache: "no-store" });
    if (!response.ok) return false;
    const body = (await response.json()) as { enabled?: unknown };
    return body.enabled === true;
  },
  now: () => Date.now(),
});

/** La fel pentru sursele politicii de conținut (setări și integrări). */
const defaultSecurityProbe = createSecurityPolicyProbe({
  read: async (origin) => {
    const response = await fetch(`${origin}${SECURITY_POLICY_PATH}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`security-policy ${response.status}`);
    return (await response.json()) as SecurityPolicyConfig;
  },
  now: () => Date.now(),
});

export const middleware = createMiddleware({
  isInMaintenance: defaultProbe,
  securityPolicy: defaultSecurityProbe,
});

/**
 * Rutele de ÎNCĂRCARE (media, documente de produs, fișiere de import) sunt scoase din middleware: cu middleware, Next
 * memorează corpul cererii înainte de orice verificare, iar pentru ele limita ar trebui ridicată la 50 MB, deci orice
 * anonim ar putea hrăni orice rută cu corpuri de 50 MB (Blocul C, C-07). Handlerele lor își citesc singure corpul pe flux,
 * cu limită proprie, și verifică origine, sesiune, permisiune și rată înaintea oricărei lucrări (testele de rută).
 * Restul rutelor rămân sub middleware, cu limita mică din `next.config.ts`.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/media$|api/admin/product-imports$|api/admin/stock-imports$|api/admin/stock-activations$|api/admin/products/[^/]+/documents$|api/admin/products/[^/]+/digital$).*)",
  ],
};
