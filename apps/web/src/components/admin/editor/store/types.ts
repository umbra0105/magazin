import type { LockReason, TextArea } from "@/messages/editable/registry";

/** Un text din catalog, atât cât îi trebuie editorului. */
export interface EditorText {
  key: string;
  area: TextArea;
  original: string;
  vars: readonly string[];
  variant: string;
  locked: LockReason | null;
}
