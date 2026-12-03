import type { ReactNode } from "react";
import type { LegalKind } from "@ecom/shared";
import { Container } from "@ecom/ui";
import { RichTextView } from "@/components/rich-text/rich-text";

/**
 * O pagină legală în vitrină: aceeași randare pentru adresa publică și pentru previzualizarea ciornei. `html` vine DOAR din
 * `renderLegalHtml` (re-curățat pe server).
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
        <RichTextView html={html} className="break-words" />
      </article>
    </Container>
  );
}
