import { getStoreMessages } from "@/messages/store";
import { BlockImage, hasImage } from "./block-image";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { CompareSlider } from "./compare-slider";
import { editField, editItem, itemAt, marked } from "./edit-mark";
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
    <Section name="intro" tone={context.look?.background}>
      <SectionHead kicker={data.kicker} context={context} />
      <Paragraphs value={data.text} context={context} className="sec-lead" field="text" />
      {data.items.length > 0 ? (
        <ul className="sec-facts">
          {data.items.map((item, index) => {
            const at = `items.${itemAt(context, item, index)}`;
            return (
              <li key={index} {...editItem(context, at)}>
                <b {...editField(context, `${at}.title`)}>{blockText(item.title, context)}</b>
                {blockText(item.text, context) ? (
                  <span {...editField(context, `${at}.text`)}>{blockText(item.text, context)}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Section>
  );
}

export function CardsBlock({ data, context }: BlockProps<"cards">) {
  return (
    <Section name="cards" id={sectionAnchor(data.title, context)} tone={context.look?.background}>
      <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
      <ul className="sec-cards">
        {data.items.map((item, index) => {
          const sizes = "(min-width: 64rem) 50vw, 100vw";
          const at = `items.${itemAt(context, item, index)}`;
          const photoMark = editField(context, `${at}.image`, `${at}.beforeImage`);
          const before =
            item.beforeImage && hasImage(item.beforeImage, context) ? item.beforeImage : null;
          const compared = before !== null && hasImage(item.image, context);
          const photo = hasImage(item.image, context) ? (
            <BlockImage media={item.image} context={context} sizes={sizes} />
          ) : null;
          const body = (
            <div className="sec-card-body">
              <h3 className="sec-subtitle" {...editField(context, `${at}.title`)}>
                {blockText(item.title, context)}
              </h3>
              {blockText(item.text, context) ? (
                <span className="sec-text" {...editField(context, `${at}.text`)}>
                  {blockText(item.text, context)}
                </span>
              ) : null}
              {blockText(item.linkLabel, context) ? (
                <span className="sec-more" {...editField(context, `${at}.linkLabel`, `${at}.href`)}>
                  {blockText(item.linkLabel, context)}
                </span>
              ) : null}
            </div>
          );
          return (
            <li key={index} className="sec-card" {...editItem(context, at)}>
              {compared ? (
                // cursorul are nevoie de atingere: fotografia nu poate fi în interiorul legăturii
                <div className="sec-card-link">
                  <div className="sec-photo" {...photoMark}>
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
                  {photo ? (
                    <span className="sec-photo" {...photoMark}>
                      {photo}
                    </span>
                  ) : null}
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
        <span className="sec-photo" {...editField(context, "image")}>
          <BlockImage media={data.image} context={context} sizes="(min-width: 64rem) 55vw, 100vw" />
        </span>
      ) : null}
      <div className="sec-column">
        <SectionHead kicker={data.kicker} title={data.title} context={context} />
        <Paragraphs value={data.text} context={context} field="text" />
        {data.items && data.items.length > 0 ? (
          <ul className="sec-band-list">
            {data.items.map((item, index) => (
              <li
                key={index}
                {...editField(context, `items.${itemAt(context, item, index)}.title`)}
              >
                {blockText(item.title, context)}
              </li>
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
        <span className="sec-backdrop" {...editField(context, "image")}>
          <BlockImage media={data.image} context={context} sizes="100vw" />
        </span>
      ) : null}
      <div className="sec-column">
        <SectionHead title={data.title} text={data.text} context={context} />
        <Buttons data={data} context={context} />
        {links ? (
          <nav className="sec-related">
            {blockText(data.linksTitle, context) ? (
              <p className="sec-kicker" {...editField(context, "linksTitle")}>
                {blockText(data.linksTitle, context)}
              </p>
            ) : null}
            <ul>
              {data.items.map((item, index) => {
                const at = `items.${itemAt(context, item, index)}`;
                return (
                  <li key={index} {...editItem(context, at)}>
                    <SafeLink href={item.href}>
                      {marked(context, `${at}.label ${at}.href`, blockText(item.label, context))}
                    </SafeLink>
                  </li>
                );
              })}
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
        {data.items.map((item, index) => {
          const at = `items.${itemAt(context, item, index)}`;
          return (
            <li key={index} {...editItem(context, at)}>
              <h3 className="sec-subtitle" {...editField(context, `${at}.title`)}>
                {blockText(item.title, context)}
              </h3>
              <Paragraphs value={item.text} context={context} field={`${at}.text`} />
            </li>
          );
        })}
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
              <li
                key={index}
                {...editField(context, `items.${itemAt(context, item, index)}.title`)}
              >
                {blockText(item.title, context)}
              </li>
            ))}
          </ul>
          <Paragraphs
            value={data.text}
            context={context}
            className="sec-text sec-after"
            field="text"
          />
        </div>
      </Section>
    );
  }
  return (
    <Section name="points" tone={data.tone} id={sectionAnchor(data.title, context)}>
      <SectionHead kicker={data.kicker} title={data.title} text={data.text} context={context} />
      <ul className="sec-points">
        {data.items.map((item, index) => {
          const at = `items.${itemAt(context, item, index)}`;
          return (
            <li key={index} {...editItem(context, at)}>
              <h3 className="sec-point" {...editField(context, `${at}.title`)}>
                {blockText(item.title, context)}
              </h3>
              <Paragraphs value={item.text} context={context} field={`${at}.text`} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function TitledTextBlock({ data, context }: BlockProps<"titledText">) {
  return (
    <Section name="text" tone={data.tone} id={sectionAnchor(data.title, context)}>
      <SectionHead kicker={data.kicker} title={data.title} context={context} />
      <Paragraphs value={data.text} context={context} field="text" />
    </Section>
  );
}

export function QuestionsBlock({ data, context }: BlockProps<"questions">) {
  return (
    <Section name="questions" tone={context.look?.background}>
      <SectionHead title={data.title} context={context} />
      <div className="sec-questions">
        {data.items.map((item, index) => {
          const at = `items.${itemAt(context, item, index)}`;
          return (
            // în editare întrebările stau deschise, ca și răspunsul să se poată atinge
            <details key={index} {...(context.edit && { open: true })} {...editItem(context, at)}>
              <summary {...editField(context, `${at}.question`)}>
                {blockText(item.question, context)}
              </summary>
              <Paragraphs value={item.answer} context={context} field={`${at}.answer`} />
            </details>
          );
        })}
      </div>
    </Section>
  );
}

export function PhotoGroupBlock({ data, context }: BlockProps<"photoGroup">) {
  const shown = data.items.flatMap((item, index) =>
    hasImage(item.image, context) ? [{ item, at: `items.${itemAt(context, item, index)}` }] : [],
  );
  if (shown.length === 0) return null;
  return (
    <Section name="photos" layout={data.layout} tone={context.look?.background}>
      <ul className="sec-gallery">
        {shown.map(({ item, at }) => (
          <li key={at} {...editItem(context, at)}>
            <figure>
              <span className="sec-photo" {...editField(context, `${at}.image`)}>
                <BlockImage
                  media={item.image}
                  context={context}
                  sizes="(min-width: 64rem) 50vw, 100vw"
                />
              </span>
              {blockText(item.caption, context) ? (
                <figcaption {...editField(context, `${at}.caption`)}>
                  {blockText(item.caption, context)}
                </figcaption>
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
