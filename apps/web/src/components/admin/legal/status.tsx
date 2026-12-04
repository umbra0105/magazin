import type { LegalVersionStatus } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal;

/** Starea unei pagini legale (docs/17 §4, 8a), calculată din versiuni; textul e mereu scris. */
export function LegalStatePills({
  published,
  draft,
}: {
  published: number | null;
  draft: "draft" | "reviewed" | null;
}) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {published !== null ? (
        <Badge variant="success" data-legal-state="published">
          {m.state.published(published)}
        </Badge>
      ) : null}
      {draft === "draft" ? (
        <Badge variant="neutral" data-legal-state="draft">
          {m.state.draft}
        </Badge>
      ) : null}
      {draft === "reviewed" ? (
        <Badge variant="info" data-legal-state="reviewed">
          {m.state.reviewed}
        </Badge>
      ) : null}
      {published === null && draft === null ? (
        <Badge variant="neutral" data-legal-state="none">
          {m.state.none}
        </Badge>
      ) : null}
    </span>
  );
}

export function LegalVersionPill({ status }: { status: LegalVersionStatus }) {
  return (
    <Badge variant={status === "published" ? "success" : "neutral"} data-version-status={status}>
      {m.versionState[status]}
    </Badge>
  );
}
