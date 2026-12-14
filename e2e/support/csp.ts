import { expect, type BrowserContext } from "@playwright/test";

/**
 * Urmărirea politicii de conținut în browser (Faza 18a): încălcările (evenimentul `securitypolicyviolation` și mesajele din
 * consolă) și antetul fiecărui DOCUMENT încărcat. Un document păstrează politica cu care a fost încărcat, deci o navigare de
 * client nu apare aici: exact asta verifică testele de încărcare completă.
 */
export interface LoadedDocument {
  path: string;
  status: number;
  headers: Record<string, string>;
  csp: string;
}

export interface CspWatch {
  violations: string[];
  documents: LoadedDocument[];
}

export async function watchCsp(context: BrowserContext): Promise<CspWatch> {
  const watch: CspWatch = { violations: [], documents: [] };
  await context.exposeBinding("__reportCspViolation", (_source, text: string) => {
    watch.violations.push(text);
  });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __reportCspViolation?: (text: string) => void })
        .__reportCspViolation;
      report?.(
        `${event.violatedDirective} | ${event.blockedURI} | ${event.documentURI} | ${event.sample}`,
      );
    });
  });
  context.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) watch.violations.push(message.text());
  });
  context.on("response", (response) => {
    const request = response.request();
    if (request.resourceType() !== "document" || request.frame().parentFrame()) return;
    const headers = response.headers();
    watch.documents.push({
      path: new URL(response.url()).pathname,
      status: response.status(),
      headers,
      csp: headers["content-security-policy"] ?? "",
    });
  });
  return watch;
}

export function directive(policy: string, name: string): string[] | null {
  const found = policy
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .find((part) => part[0] === name);
  return found ? found.slice(1) : null;
}

/** Politica strictă: scripturi doar de pe origine cu nonce, fără `unsafe-inline` și fără `unsafe-eval`. */
export function expectStrictPolicy(policy: string, where: string): void {
  const script = directive(policy, "script-src");
  expect(script, `${where}: ${policy}`).not.toBeNull();
  expect(script, where).toContain("'self'");
  expect(
    script!.some((value) => value.startsWith("'nonce-")),
    where,
  ).toBe(true);
  expect(script, where).not.toContain("'unsafe-inline'");
  expect(script, where).not.toContain("'unsafe-eval'");
  expect(directive(policy, "default-src"), where).toEqual(["'self'"]);
}

/** Politica paginilor din cache: fără restricție de scripturi, restul directivelor rămân. */
export function expectCachedPolicy(policy: string, where: string): void {
  expect(directive(policy, "script-src"), where).toBeNull();
  expect(directive(policy, "default-src"), where).toBeNull();
  expect(directive(policy, "object-src"), where).toEqual(["'none'"]);
  expect(directive(policy, "base-uri"), where).toEqual(["'self'"]);
  expect(directive(policy, "frame-ancestors"), where).toEqual(["'self'"]);
  expect(directive(policy, "script-src-attr"), where).toEqual(["'none'"]);
}

/** Ultimul document încărcat (cel al cărui antet guvernează pagina de acum). */
export const currentDocument = (watch: CspWatch): LoadedDocument => watch.documents.at(-1)!;
