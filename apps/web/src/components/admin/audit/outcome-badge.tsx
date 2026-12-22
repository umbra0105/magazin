import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.journal;

export function OutcomeBadge({ outcome }: { outcome: string }) {
  const variant = outcome === "success" ? "success" : outcome === "denied" ? "warning" : "danger";
  return (
    <Badge variant={variant} data-outcome={outcome}>
      {m.outcomes[outcome as keyof typeof m.outcomes] ?? outcome}
    </Badge>
  );
}
