import { getStoreMessages } from "@/messages/store";
import { BlockImage, hasImage } from "./block-image";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { CompareSlider } from "./compare-slider";
import { PoolPlan } from "./pool-plan";
import {
  Buttons,
  Paragraphs,
  SafeLink,
  Section,
  SectionHead,
  sectionAnchor,
} from "./section-parts";

const portfolio = getStoreMessages().storefront.portfolio;
const sections = getStoreMessages().storefront.sections;

/** Secțiunile de conținut adăugate odată cu temele de aspect. Tot textul vine din bloc. */

export function IntroBlock({ data, context }: BlockProps<"intro">) {
  return (
    <Section name="intro">
      <SectionHead kicker={data.kicker} context={context} />
      <Paragraphs value={data.text} context={context} className="sec-lead" />
      {data.items.length > 0 ? (
        <ul className="sec-facts">
          {data.items.map((item, index) => (
            <li key={index}>
              <b>{blockText(item.title, context)}</b>
              {blockText(item.text, context) ? <span>{blockText(item.text, context)}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

export function CardsBlock({ data, context }: BlockProps<"cards">) {
  return (
    <Section name="cards" id={sectionAnchor(data.title, context)}>
      <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
      <ul className="sec-cards">
        {data.items.map((item, index) => {
          const sizes = "(min-width: 64rem) 50vw, 100vw";
          const before =
            item.beforeImage && hasImage(item.beforeImage, context) ? item.beforeImage : null;
          const compared = before !== null && hasImage(item.image, context);
          const photo = hasImage(item.image, context) ? (
            <BlockImage media={item.image} context={context} sizes={sizes} />
          ) : null;
          const body = (
            <div className="sec-card-body">
              <h3 className="sec-subtitle">{blockText(item.title, context)}</h3>
              {blockText(item.text, context) ? (
                <span className="sec-text">{blockText(item.text, context)}</span>
              ) : null}
              {blockText(item.linkLabel, context) ? (
                <span className="sec-more">{blockText(item.linkLabel, context)}</span>
              ) : null}
            </div>
          );
          return (
            <li key={index} className="sec-card">
              {compared ? (
                // cursorul are nevoie de atingere: fotografia nu poate fi în interiorul legăturii
                <div className="sec-card-link">
                  <div className="sec-photo">
                    <CompareSlider
                      before={<BlockImage media={before} context={context} sizes={sizes} />}
                      after={photo}
                      beforeLabel={portfolio.before}
                      afterLabel={portfolio.after}
                      sliderLabel={sections.compare}
                    />
                  </div>
                  <SafeLink href={item.href}>{body}</SafeLink>
                </div>
              ) : (
                <SafeLink href={item.href} className="sec-card-link">
                  {photo ? <span className="sec-photo">{photo}</span> : null}
                  {body}
                </SafeLink>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function FeatureBandBlock({ data, context }: BlockProps<"featureBand">) {
  return (
    <Section name="band" tone="dark" effect={data.effect}>
      {hasImage(data.image, context) ? (
        <span className="sec-photo">
          <BlockImage media={data.image} context={context} sizes="(min-width: 64rem) 55vw, 100vw" />
        </span>
      ) : null}
      <div className="sec-column">
        <SectionHead kicker={data.kicker} title={data.title} context={context} />
        <Paragraphs value={data.text} context={context} />
        {data.items && data.items.length > 0 ? (
          <ul className="sec-band-list">
            {data.items.map((item, index) => (
              <li key={index}>{blockText(item.title, context)}</li>
            ))}
          </ul>
        ) : null}
        <Buttons data={data} context={context} />
      </div>
    </Section>
  );
}

export function CallToActionBlock({ data, context }: BlockProps<"callToAction">) {
  const links = data.items.length > 0;
  return (
    <Section name="cta" tone="dark" effect={data.effect}>
      {hasImage(data.image, context) ? (
        <span className="sec-backdrop">
          <BlockImage media={data.image} context={context} sizes="100vw" />
        </span>
      ) : null}
      <div className="sec-column">
        <SectionHead title={data.title} text={data.text} context={context} />
        <Buttons data={data} context={context} />
        {links ? (
          <nav className="sec-related">
            {blockText(data.linksTitle, context) ? (
              <p className="sec-kicker">{blockText(data.linksTitle, context)}</p>
            ) : null}
            <ul>
              {data.items.map((item, index) => (
                <li key={index}>
                  <SafeLink href={item.href}>{blockText(item.label, context)}</SafeLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
    </Section>
  );
}

export function StepsBlock({ data, context }: BlockProps<"steps">) {
  return (
    <Section name="steps" tone={data.tone} id={sectionAnchor(data.title, context)}>
      <div className="sec-column">
        <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
        {data.illustration === "pool" ? <PoolPlan /> : null}
      </div>
      <ol className="sec-steps">
        {data.items.map((item, index) => (
          <li key={index}>
            <h3 className="sec-subtitle">{blockText(item.title, context)}</h3>
            <Paragraphs value={item.text} context={context} />
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function PointListBlock({ data, context }: BlockProps<"pointList">) {
  // puncte fără explicații: listă scurtă cu bifă, iar textul secțiunii devine nota de sub ea
  if (data.items.every((item) => !blockText(item.text, context))) {
    return (
      <Section name="points" tone={data.tone} id={sectionAnchor(data.title, context)}>
        <SectionHead kicker={data.kicker} title={data.title} context={context} />
        <div>
          <ul className="sec-checks">
            {data.items.map((item, index) => (
              <li key={index}>{blockText(item.title, context)}</li>
            ))}
          </ul>
          <Paragraphs value={data.text} context={context} className="sec-text sec-after" />
        </div>
      </Section>
    );
  }
  return (
    <Section name="points" tone={data.tone} id={sectionAnchor(data.title, context)}>
      <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
      <ul className="sec-points">
        {data.items.map((item, index) => (
          <li key={index}>
            <h3 className="sec-point">{blockText(item.title, context)}</h3>
            <Paragraphs value={item.text} context={context} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function TitledTextBlock({ data, context }: BlockProps<"titledText">) {
  return (
    <Section name="text" tone={data.tone} id={sectionAnchor(data.title, context)}>
      <SectionHead kicker={data.kicker} title={data.title} context={context} />
      <Paragraphs value={data.text} context={context} />
    </Section>
  );
}

export function QuestionsBlock({ data, context }: BlockProps<"questions">) {
  return (
    <Section name="questions">
      <SectionHead title={data.title} context={context} />
      <div className="sec-questions">
        {data.items.map((item, index) => (
          <details key={index}>
            <summary>{blockText(item.question, context)}</summary>
            <Paragraphs value={item.answer} context={context} />
          </details>
        ))}
      </div>
    </Section>
  );
}

export function PhotoGroupBlock({ data, context }: BlockProps<"photoGroup">) {
  const shown = data.items.filter((item) => hasImage(item.image, context));
  if (shown.length === 0) return null;
  return (
    <Section name="photos" layout={data.layout}>
      <ul className="sec-gallery">
        {shown.map((item, index) => (
          <li key={index}>
            <figure>
              <span className="sec-photo">
                <BlockImage
                  media={item.image}
                  context={context}
                  sizes="(min-width: 64rem) 50vw, 100vw"
                />
              </span>
              {blockText(item.caption, context) ? (
                <figcaption>{blockText(item.caption, context)}</figcaption>
              ) : null}
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Locul conținutului propriu al unei pagini a magazinului; pe alte pagini nu arată nimic. */
export function PageContentBlock({ context }: BlockProps<"pageContent">) {
  return context.content ? <>{context.content}</> : null;
}
