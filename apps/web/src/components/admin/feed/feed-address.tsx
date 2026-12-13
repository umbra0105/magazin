"use client";

import { useState } from "react";
import { Button, buttonVariants } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed.address;

/** Adresa feed-ului, cu «Copiază» și «Deschide» (docs/17 §13a). Starea copierii se anunță într-o regiune `aria-live`. */
export function FeedAddress({ url }: { url: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4" data-feed-address>
      <h2 className="text-section">{m.title}</h2>
      <p className="break-all text-body select-all" data-feed-url>
        {url}
      </p>
      <p className="text-label text-ink-secondary">{m.help}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={copy} data-feed-copy>
          {status === "copied" ? m.copied : m.copy}
        </Button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          {m.open}
        </a>
        <span role="status" aria-live="polite" className="text-label text-ink-secondary">
          {status === "failed" ? m.copyFailed : status === "copied" ? m.copied : ""}
        </span>
      </div>
    </div>
  );
}
