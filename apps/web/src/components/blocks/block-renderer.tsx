import type { Block, BlockType } from "@ecom/core";
import { Container, cn } from "@ecom/ui";
import type { BlockComponent, BlockContext } from "./block-context";
import { lookAttributes } from "./look";
import { BLOCK_RENDERERS, FULL_WIDTH_BLOCKS, THEME_RENDERERS } from "./registry";

interface Group {
  full: boolean;
  items: { block: Block; index: number }[];
}

/** Blocurile alăturate care stau în container merg în ACELAȘI container; cele pe toată lățimea stau singure. */
export function groupBlocks(blocks: readonly Block[]): Group[] {
  const groups: Group[] = [];
  blocks.forEach((block, index) => {
    const full = FULL_WIDTH_BLOCKS.has(block.type);
    const last = groups[groups.length - 1];
    if (!full && last && !last.full) last.items.push({ block, index });
    else groups.push({ full, items: [{ block, index }] });
  });
  return groups;
}

/**
 * Pagina din blocuri (`docs/03` §3). Titlul paginii (`h1`) e unul singur: primul hero îl poartă; fără niciun hero, apare
 * titlul paginii (sau, la pagina de start, doar pentru cititoarele de ecran).
 */
export function BlockRenderer({
  blocks,
  context,
  heading,
  hideHeading = false,
}: {
  blocks: readonly Block[];
  context: BlockContext;
  /** Titlul folosit când niciun bloc nu îl poartă. */
  heading: string;
  hideHeading?: boolean;
}) {
  const headingIndex = blocks.findIndex((block) => block.type === "hero");
  const render = ({ block, index }: { block: Block; index: number }) => {
    const own = THEME_RENDERERS[context.theme ?? "default"]?.[block.type];
    const Component = (own ?? BLOCK_RENDERERS[block.type]) as BlockComponent<BlockType>;
    const node = (
      <Component
        key={block.id}
        data={block.data}
        context={block.style ? { ...context, look: block.style } : context}
        isPageHeading={index === headingIndex}
        first={index === 0}
      />
    );
    if (!context.edit && !block.style) return node;
    return (
      <div
        key={block.id}
        className="contents"
        {...lookAttributes(block.style)}
        {...(context.edit && {
          "data-cms-block": block.id,
          "data-cms-type": block.type,
          // o secțiune fără nimic de arătat (nu există produse, funcția e oprită) spune asta în editor
          "data-cms-empty": context.edit.emptyText,
        })}
      >
        {node}
      </div>
    );
  };
  return (
    <>
      {headingIndex < 0 ? (
        hideHeading ? (
          <h1 className="sr-only">{heading}</h1>
        ) : (
          <Container className="pt-section">
            <h1
              className="heading-display text-headline text-balance"
              {...(context.edit && { "data-cms-title": "" })}
            >
              {heading}
            </h1>
          </Container>
        )
      ) : null}
      {groupBlocks(blocks).map((group, position) =>
        group.full ? (
          group.items.map(render)
        ) : (
          <Container
            key={group.items[0]?.block.id}
            className={cn("flex flex-col gap-section pb-section", position === 0 && "pt-section")}
          >
            {group.items.map(render)}
          </Container>
        ),
      )}
    </>
  );
}
