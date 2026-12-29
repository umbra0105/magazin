import type { ReactNode } from "react";
import { PreviewTextsProvider } from "@/components/admin/editor/preview-texts-provider";
import { SentryClient } from "@/components/sentry-client";
import { StoreTextsProvider } from "@/components/store-texts-provider";
import { getEditorPreview } from "@/lib/editor-preview";
import { fontVariableClasses } from "@/lib/fonts";
import { loadPublishedStore } from "@/lib/store-content";
import "./globals.css";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const preview = await getEditorPreview();
  const texts = preview ? preview.texts : (await loadPublishedStore()).texts;
  return (
    // suppressHydrationWarning: scriptul de temă din admin setează `color-scheme` pe <html> înainte de hidratare.
    <html lang="ro" className={fontVariableClasses} suppressHydrationWarning>
      <head>
        {/* Tema din Branding. Render-blocking în <head> = fără flash de temă greșită. */}
        {/* eslint-disable-next-line @next/next/no-css-tags -- CSS generat dinamic de ruta /theme.css, nu un fișier din bundle */}
        <link rel="stylesheet" href="/theme.css" />
      </head>
      <body>
        {preview ? (
          <PreviewTextsProvider texts={texts}>{children}</PreviewTextsProvider>
        ) : (
          <StoreTextsProvider texts={texts}>{children}</StoreTextsProvider>
        )}
        <SentryClient />
      </body>
    </html>
  );
}
