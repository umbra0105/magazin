import { RichTextView } from "@/components/rich-text/rich-text";
import { renderBlockHtml } from "@/lib/block-rich-text";
import type { BlockProps } from "./block-context";

/** Text liber: HTML re-sanitizat pe server, pus în pagină DOAR prin componenta de randare a descrierilor. */
export async function RichTextBlock({ data }: BlockProps<"richText">) {
  const html = await renderBlockHtml(data.html);
  if (!html) return null;
  return (
    <div className="w-full max-w-3xl">
      <RichTextView html={html} />
    </div>
  );
}
