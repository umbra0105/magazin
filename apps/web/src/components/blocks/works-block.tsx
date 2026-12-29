import { listPreviewWorks } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getStorage } from "@/lib/media";
import { listPortfolioWorks, portfolioEnabled } from "@/lib/portfolio";
import { getStoreMessages } from "@/messages/store";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { Carousel } from "./carousel";
import { marked } from "./edit-mark";
import { Section, SectionHead, SafeLink } from "./section-parts";
import { WorkCard, type ShownWork } from "./work-card";

const m = getStoreMessages().storefront.sections;

/**
 * Lucrările într-o secțiune de pagină. Cu funcția oprită sau fără lucrări, secțiunea lipsește cu totul (fără titlu gol,
 * fără legături moarte). Publicul vede doar lucrările publicate; previzualizarea ciornei le arată și pe celelalte, marcate.
 */
export async function WorksBlock({ data, context }: BlockProps<"portfolioWorks">) {
  if (!(await portfolioEnabled())) return null;
  const typeSlug = data.workType ?? "";
  const works: ShownWork[] = context.preview
    ? await listPreviewWorks(getDb(), getStorage(), context.preview.subject, {
        ...(typeSlug !== "" && { typeSlug }),
        take: data.count,
      })
    : (await listPortfolioWorks(typeSlug)).slice(0, data.count);
  if (works.length === 0) return null;

  const cards = works.map((work) => <WorkCard key={work.id} work={work} />);
  const more = blockText(data.linkLabel, context);

  return (
    <Section name="works" layout={data.layout} tone={context.look?.background}>
      <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
      {data.layout === "carousel" ? (
        <Carousel previousLabel={m.previous} nextLabel={m.next}>
          {cards}
        </Carousel>
      ) : (
        <ul className="sec-grid">{cards}</ul>
      )}
      {more && data.linkHref ? (
        <p className="sec-after">
          <SafeLink href={data.linkHref} className="sec-more">
            {marked(context, "linkLabel linkHref", more)}
          </SafeLink>
        </p>
      ) : null}
    </Section>
  );
}
