import type { PermissionSubject } from "@ecom/core";
import type { EditorBlock, EditorState } from "@/components/admin/editor/types";
import { getPageService } from "./cms-admin";
import { blockThumbs } from "./cms-thumbs";

/** Ciorna unei pagini pentru editorul de pe pagină (serviciul cere `content.read`). */
export async function editorState(
  subject: PermissionSubject,
  pageId: string,
): Promise<EditorState> {
  const page = await getPageService().get(subject, pageId);
  return {
    stamp: page.stamp,
    title: page.title,
    status: page.status,
    hasUnpublishedChanges: page.hasUnpublishedChanges,
    blocks: page.blocks as unknown as EditorBlock[],
    thumbs: await blockThumbs(subject, page.blocks),
    skippedCount: page.skipped.length,
  };
}
