"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import { refreshFeedAction } from "@/app/(admin)/admin/marketing/feed-merchant/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;

/** «Regenerează acum» (cu `marketing.manage`): reconstruiește feed-ul și reîncarcă ecranul cu cifrele noi. */
export function FeedRefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const refresh = () => {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await refreshFeedAction({});
        if (!result.ok) {
          setMessage({
            text: (result.code && m.errors[result.code]) || m.address.refreshFailed,
            error: true,
          });
          return;
        }
        setMessage({ text: m.address.refreshed, error: false });
        router.refresh();
      } catch {
        setMessage({ text: m.address.refreshFailed, error: true });
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={refresh}
        data-feed-refresh
      >
        {pending ? m.address.refreshing : m.address.refresh}
      </Button>
      <span
        role={message?.error ? "alert" : "status"}
        className={
          message?.error ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"
        }
      >
        {message?.text ?? ""}
      </span>
    </div>
  );
}
