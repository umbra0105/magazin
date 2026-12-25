import { StoreImage } from "@ecom/ui";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { ProcessLine } from "./showcase-process-line";
import { ShowcaseSection, ShowcaseTitle } from "./showcase-section";
import { StepDrawingArt } from "./step-drawing";

/** Etapele de lucru, în zig-zag, fiecare cu desenul și numărul ei. */
export function ProcessStepsBlock({ data, context, anchor }: BlockProps<"processSteps">) {
  const drawingOf = (step: BlockProps<"processSteps">["data"]["steps"][number]) => {
    const own = step.drawingImage ? context.images[step.drawingImage.mediaId] : undefined;
    return own ? (
      <StoreImage
        src={own.src}
        {...(own.srcSet ? { srcSet: own.srcSet } : {})}
        alt=""
        width={own.width}
        height={own.height}
        sizes="8.5rem"
        className="size-full rounded-full object-cover"
      />
    ) : (
      <StepDrawingArt drawing={step.drawing} />
    );
  };
  return (
    <ShowcaseSection block="processSteps" anchor={anchor}>
      <ShowcaseTitle title={blockText(data.title, context) ?? ""} />
      <ProcessLine>
        <ol>
          {data.steps.map((step, index) => (
            <li key={index}>
              <span className="showcase-art" data-art>
                {drawingOf(step)}
                <b>{index + 1}</b>
              </span>
              <div>
                <h3 className="text-subhead font-semibold">{blockText(step.title, context)}</h3>
                <p className="mt-1 text-ink-secondary">{blockText(step.text, context)}</p>
              </div>
            </li>
          ))}
        </ol>
      </ProcessLine>
    </ShowcaseSection>
  );
}
