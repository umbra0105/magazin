import Link from "next/link";
import { can, parseConsentVersion, type PermissionSubject } from "@ecom/core";
import type { LegalKind } from "@ecom/shared";
import { getLegalService } from "@/lib/legal-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.orders.detail.customer;

/**
 * «Vezi textul acceptat» pe comandă (Faza 16d): textul bifei salvat pe comandă și, când acordul e legat de versiunile
 * paginilor, legăturile spre exact acele versiuni (care nu se mai pot modifica). Fără `legal.read`, la un acord pe
 * versiuni rămâne doar referința scrisă deasupra.
 */
export async function AcceptedTerms({
  subject,
  consent,
}: {
  subject: PermissionSubject;
  consent: { version: string; text: string };
}) {
  const versions = parseConsentVersion(consent.version);
  if (versions && !can(subject, "legal.read")) return null;
  const pages: { kind: LegalKind; id: string; label: string }[] = [];
  if (versions) {
    const service = getLegalService();
    for (const [kind, number, label] of [
      ["terms", versions.terms, m.consentTerms(versions.terms)],
      ["privacy", versions.privacy, m.consentPrivacy(versions.privacy)],
    ] as const) {
      const found = await service.versionByNumber(subject, kind, number);
      if (found) pages.push({ kind, id: found.id, label });
    }
  }
  return (
    <details data-accepted-terms>
      <summary className="cursor-pointer rounded-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
        {m.viewConsent}
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <blockquote className="rounded-lg bg-surface-subtle p-3 text-body break-words">
          {consent.text}
        </blockquote>
        {pages.length > 0 ? (
          <ul className="flex flex-col gap-1 text-body">
            {pages.map((page) => (
              <li key={page.kind}>
                <Link
                  href={`/admin/continut/pagini-legale/${page.kind}/${page.id}`}
                  className="rounded-sm text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
