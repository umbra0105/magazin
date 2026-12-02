import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.pages;

/** Starea unei pagini, mereu scrisă (nu doar culoare), cu indicatorul de modificări nepublicate. */
export function PageStatus({
  status,
  unpublished,
}: {
  status: "draft" | "published";
  unpublished: boolean;
}) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge variant={status === "published" ? "success" : "neutral"} data-page-status={status}>
        {m.status[status]}
      </Badge>
      {unpublished ? <Badge variant="warning">{m.unpublishedChanges}</Badge> : null}
    </span>
  );
}
