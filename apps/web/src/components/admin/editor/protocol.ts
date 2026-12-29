/**
 * Mesajele dintre editor (fereastra mare) și pagină (cadrul `iframe`, aceeași origine). Fiecare parte acceptă doar mesaje de
 * la cealaltă, de pe aceeași origine.
 */
export const EDITOR_SOURCE = "cms-editor";
export const FRAME_SOURCE = "cms-frame";

/** Conținut care se schimbă în altă parte decât în pagină. */
export type Elsewhere =
  | { kind: "product"; slug: string }
  | {
      kind:
        "works" | "categories" | "brands" | "blog" | "header" | "footer" | "banners" | "contact";
    };

export interface FrameSelection {
  /** Secțiunea apăsată; lipsă = antet, subsol sau anunț. */
  blockId?: string;
  /** Câmpurile elementului apăsat (căi în datele secțiunii). */
  fields?: string[];
  /** Elementul de listă apăsat în afara câmpurilor lui («items.2»). */
  item?: string;
  elsewhere?: Elsewhere;
  /** Titlul paginii (cel de deasupra secțiunilor). */
  title?: true;
}

export type FrameMessage =
  | { source: typeof FRAME_SOURCE; type: "ready" }
  | { source: typeof FRAME_SOURCE; type: "select"; selection: FrameSelection };

export type EditorMessage =
  | { source: typeof EDITOR_SOURCE; type: "refresh" }
  | {
      source: typeof EDITOR_SOURCE;
      type: "show";
      blockId: string | null;
      fields: string[];
      scroll: boolean;
    };
