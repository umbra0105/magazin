import type { ReactNode } from "react";
import type { LegalKind } from "@ecom/shared";
import { Container } from "@ecom/ui";
import { RichTextView } from "@/components/rich-text/rich-text";
import { splitWithdrawalForm } from "@/lib/legal-withdrawal";
import { getMessages } from "@/messages";
import { PrintWithdrawalButton } from "./print-button";

const m = getMessages().storefront.legalPage;

/**
 * O pagină legală în vitrină: aceeași randare pentru adresa publică și pentru previzualizarea ciornei. `html` vine DOAR din
 * `renderLegalHtml` (re-curățat pe server). La pagina de retur, formularul de retragere e o secțiune cu «Imprimă».
 */
export function LegalArticle({
  kind,
  title,
  meta,
  html,
  breadcrumbs,
}: {
  kind: LegalKind;
  title: string;
  /** «Versiunea N, în vigoare din …» sau mențiunea de ciornă. */
  meta: string;
  html: string;
  breadcrumbs?: ReactNode;
}) {
  const split = kind === "returns" ? splitWithdrawalForm(html) : null;
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      {breadcrumbs}
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-6" data-legal-page={kind}>
        <header className="flex flex-col gap-3">
          <h1 className="heading-display text-headline text-balance break-words">{title}</h1>
          <p className="text-sm text-ink-secondary" data-legal-meta>
            {meta}
          </p>
        </header>
        {split ? (
          <>
            {split.before ? <RichTextView html={split.before} className="break-words" /> : null}
            <section
              data-withdrawal-form
              className="flex flex-col gap-4 rounded-card border border-line-subtle p-4 sm:p-6"
            >
              <RichTextView html={split.form} className="break-words" />
              <PrintWithdrawalButton label={m.print} />
            </section>
            {split.after ? <RichTextView html={split.after} className="break-words" /> : null}
          </>
        ) : (
          <RichTextView html={html} className="break-words" />
        )}
      </article>
    </Container>
  );
}
