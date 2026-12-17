import type { ComponentType, ReactNode } from "react";
import type { ExtensionBlockDefinition, PageImage } from "@ecom/core";

/**
 * Ce primește randarea unui bloc din extensie (Faza 19): datele VALIDATE cu schema construită din câmpurile declarate (HTML-ul din
 * câmpurile de text îmbogățit e deja sanitizat) și imaginile paginii, cu adresele publice (cheia = `mediaId` din câmpurile de tip
 * `media`). Niciun alt context: fără date despre clienți, comenzi sau costuri.
 */
export interface ExtensionBlockProps {
  data: Record<string, unknown>;
  images: Record<string, PageImage>;
  /**
   * Singura cale de a pune text îmbogățit în pagină: RE-SANITIZEAZĂ HTML-ul pe server și îl desenează prin componenta comună a
   * descrierilor. O extensie NU pune HTML brut în pagină pe altă cale (generatorul o respinge).
   */
  RichText: (props: { html: string }) => ReactNode | Promise<ReactNode>;
}

export interface ExtensionBlockModule {
  key: string;
  definition: ExtensionBlockDefinition;
  Render: ComponentType<ExtensionBlockProps>;
}
