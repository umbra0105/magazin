import { isExtensionBlockTypeShape, type Block, type BlockType } from "@ecom/core";
import { Container, cn } from "@ecom/ui";
import type { BlockData } from "@ecom/core";
import type { BlockComponent, BlockContext } from "./block-context";
import { ExtensionBlockView } from "./extension-block";
import { BLOCK_RENDERERS, FULL_WIDTH_BLOCKS } from "./registry";

interface Group {
  full: boolean;
  items: { block: Block; index: number }[];
}

/** Blocurile alăturate care stau în container merg în ACELAȘI container; cele pe toată lățimea stau singure. */
export function groupBlocks(blocks: readonly Block[]): Group[] {
  const groups: Group[] = [];
  blocks.forEach((block, index) => {
    const full = (FULL_WIDTH_BLOCKS as ReadonlySet<string>).has(block.type);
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
    // blocurile din extensii (Faza 19): date validate la citire; fără modulul lor se sar, iar o eroare de randare e izolată
    if (isExtensionBlockTypeShape(block.type)) {
      return (
        <ExtensionBlockView
          key={block.id}
          type={block.type}
          data={block.data as Record<string, unknown>}
          images={context.images}
        />
      );
    }
    const Component = BLOCK_RENDERERS[block.type as BlockType] as BlockComponent<BlockType>;
    return (
      <Component
        key={block.id}
        data={block.data as BlockData<BlockType>}
        context={context}
        isPageHeading={index === headingIndex}
        first={index === 0}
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
