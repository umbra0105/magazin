import { getStoreMessages } from "@/messages/store";
import { BlockImage, hasImage } from "./block-image";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { CompareSlider } from "./compare-slider";
import { Section, SectionHead } from "./section-parts";

const m = getStoreMessages().storefront.sections;

/** Apare doar cu amândouă fotografiile. */
export function BeforeAfterBlock({ data, context }: BlockProps<"beforeAfter">) {
  if (!hasImage(data.beforeImage, context) || !hasImage(data.afterImage, context)) return null;
  const sizes = "(min-width: 64rem) 64rem, 100vw";
  return (
    <Section name="compare">
      <SectionHead title={data.title} text={data.text} context={context} />
      <CompareSlider
        before={<BlockImage media={data.beforeImage} context={context} sizes={sizes} />}
        after={<BlockImage media={data.afterImage} context={context} sizes={sizes} />}
        beforeLabel={blockText(data.beforeLabel, context) ?? ""}
        afterLabel={blockText(data.afterLabel, context) ?? ""}
        sliderLabel={m.compare}
      />
    </Section>
  );
}
