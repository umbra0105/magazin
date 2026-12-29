import { isExternalHttps, isSafeLink, slugify } from "@ecom/core";
import type { ReactNode } from "react";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockContext } from "./block-context";
import { blockButton, blockText } from "./block-text";
import { editField } from "./edit-mark";

/**
 * Piesele comune ale secțiunilor: un singur marcaj pentru toate temele (`data-section`, `data-tone`, clasele `sec-*`);
 * aspectul îl dă foaia de stil a temei. Nicio componentă de aici nu are text propriu.
 */

/**
 * Ancora unei secțiuni, din titlul ei: un buton al paginii poate duce la ea («/adresa-paginii#sectiune-titlul»).
 */
export function sectionAnchor(title: string | undefined, context: BlockContext) {
  const text = blockText(title ?? "", context);
  return text ? `sectiune-${slugify(text)}` : undefined;
}

export function Section({
  name,
  id,
  tone = "plain",
  effect,
  layout,
  children,
}: {
  name: string;
  id?: string | undefined;
  tone?: string | undefined;
  /** Mișcarea decorativă cerută de bloc; o desenează doar temele care o au. */
  effect?: string | undefined;
  layout?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section
      className="sec"
      {...(id && { id })}
      data-section={name}
      data-tone={tone}
      {...(layout && { "data-layout": layout })}
    >
      {effect && effect !== "none" ? (
        <span aria-hidden="true" className="fx" data-fx={effect} />
      ) : null}
      <div className="sec-inner">{children}</div>
    </section>
  );
}

/** Textul liber simplu: un rând gol începe un paragraf nou. */
export function Paragraphs({
  value,
  context,
  className = "sec-text",
  field,
}: {
  value: string | undefined;
  context: BlockContext;
  className?: string;
  /** Calea câmpului afișat, pentru editorul de pe pagină. */
  field: string;
}) {
  const text = blockText(value ?? "", context);
  if (!text) return null;
  return (
    <div className={className} {...editField(context, field)}>
      {text
        .split(/\n\s*\n/)
        .filter((part) => part.trim() !== "")
        .map((part, index) => (
          <p key={index}>{part.trim()}</p>
        ))}
    </div>
  );
}

export function SectionHead({
  kicker,
  title,
  text,
  context,
  heading,
}: {
  kicker?: string;
  title?: string;
  text?: string;
  context: BlockContext;
  heading?: "h1" | "h2";
}) {
  const Heading = heading ?? "h2";
  const small = blockText(kicker ?? "", context);
  const main = blockText(title ?? "", context);
  if (!small && !main && !blockText(text ?? "", context)) return null;
  return (
    <header className="sec-head">
      {small ? (
        <p className="sec-kicker" {...editField(context, "kicker")}>
          {small}
        </p>
      ) : null}
      {main ? (
        <Heading className="sec-title" {...editField(context, "title")}>
          {main}
        </Heading>
      ) : null}
      <Paragraphs value={text} context={context} field="text" />
    </header>
  );
}

export interface ButtonPair {
  buttonLabel?: string | undefined;
  buttonHref?: string | undefined;
  secondButtonLabel?: string | undefined;
  secondButtonHref?: string | undefined;
}

/** Până la două butoane; fiecare cere și text, și adresă sigură. */
export function Buttons({ data, context }: { data: ButtonPair; context: BlockContext }) {
  const first = blockButton(data.buttonLabel ?? "", data.buttonHref ?? "", context);
  const second = blockButton(data.secondButtonLabel ?? "", data.secondButtonHref ?? "", context);
  if (!first && !second) return null;
  return (
    <div className="sec-actions">
      {first ? (
        <ContentLink link={first.link} className="sec-button">
          <span {...editField(context, "buttonLabel", "buttonHref")}>{first.label}</span>
        </ContentLink>
      ) : null}
      {second ? (
        <ContentLink link={second.link} className="sec-button sec-button-ghost">
          <span {...editField(context, "secondButtonLabel", "secondButtonHref")}>
            {second.label}
          </span>
        </ContentLink>
      ) : null}
    </div>
  );
}

/** O legătură scrisă de administrator, verificată din nou; fără adresă sigură rămâne doar conținutul. */
export function SafeLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  if (!href || !isSafeLink(href)) return <span className={className}>{children}</span>;
  return (
    <ContentLink link={{ href, external: isExternalHttps(href) }} {...(className && { className })}>
      {children}
    </ContentLink>
  );
}
