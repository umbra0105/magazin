import type { FieldSpec, PageEditorOptions } from "@ecom/core";
import type { FieldErrors } from "./field-error";

/** Ce au la îndemână controalele câmpurilor de bloc. */
export interface FieldEnvironment {
  options: PageEditorOptions;
  /** Miniaturile imaginilor alese (doar cu `media.read`). */
  thumbs: Readonly<Record<string, string>>;
  setThumb: (mediaId: string, url: string) => void;
  canPickMedia: boolean;
  /** Fără drept de scriere, editorul de text e doar pentru citire (un `fieldset` dezactivat nu-l oprește). */
  canWrite: boolean;
}

export interface FieldControlProps {
  /** `id`-ul de bază al controlului (unic în pagină). */
  id: string;
  /** Calea câmpului, ca în erorile serverului (`blocks.0.data.title`). */
  path: string;
  spec: FieldSpec;
  label: string;
  hint?: string | undefined;
  choices?: Readonly<Record<string, string>> | undefined;
  value: unknown;
  onChange: (value: unknown) => void;
  errors: FieldErrors;
  env: FieldEnvironment;
}
