import type { BlockStyle, BlockType } from "@ecom/core";

/** O secțiune, așa cum o ține editorul. */
export interface EditorBlock {
  id: string;
  type: BlockType;
  data: Record<string, unknown>;
  hidden?: true;
  style?: BlockStyle;
}

/** Ciorna paginii, cum e acum în bază. Fiecare acțiune a editorului o întoarce proaspătă. */
export interface EditorState {
  /** Se dă înapoi la scriere: o ciornă schimbată între timp în alt loc nu se suprascrie. */
  stamp: string;
  title: string;
  status: "draft" | "published";
  hasUnpublishedChanges: boolean;
  blocks: EditorBlock[];
  /** Miniaturile fotografiilor din secțiuni. */
  thumbs: Record<string, string>;
  /** Secțiuni care nu se mai pot citi (dispar la prima salvare). */
  skippedCount: number;
}
