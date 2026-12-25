import { blockAnchors, type Block, type BlockType } from "@ecom/core";
import { Container, cn } from "@ecom/ui";
import type { BlockComponent, BlockContext } from "./block-context";
import { BLOCK_RENDERERS, FULL_WIDTH_BLOCKS } from "./registry";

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
  const shown = blocks.filter((block) => block.hidden !== true);
  const headingIndex = shown.findIndex(
    (block) => block.type === "hero" || block.type === "slideshowHero",
  );
  const anchors = blockAnchors(shown);
  const render = ({ block, index }: { block: Block; index: number }) => {
    const Component = BLOCK_RENDERERS[block.type] as BlockComponent<BlockType>;
    return (
      <Component
        key={block.id}
        data={block.data}
        context={context}
        isPageHeading={index === headingIndex}
        first={index === 0}
        anchor={anchors.get(block.id)}
      />
    );
  };
  return (
    <>
      {headingIndex < 0 ? (
        hideHeading ? (
          <h1 className="sr-only">{heading}</h1>
        ) : (
          <Container className="pt-section">
            <h1 className="heading-display text-headline text-balance">{heading}</h1>
          </Container>
        )
      ) : null}
      {groupBlocks(shown).map((group, position) =>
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
