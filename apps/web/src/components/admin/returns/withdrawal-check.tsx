import type { WithdrawalRow } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.returns.withdrawals.check;

/** Ce trebuie verificat la o declarație de retragere, ca insigne. */
export function WithdrawalCheck({
  row,
}: {
  row: Pick<WithdrawalRow, "orderMatch" | "deadline" | "hasException">;
}) {
  const notes = [
    row.orderMatch === "not_found" ? m.not_found : null,
    row.orderMatch === "email_mismatch" ? m.email_mismatch : null,
    row.deadline === "expired" ? m.expired : null,
    row.hasException ? m.exception : null,
  ].filter((note): note is string => note !== null);
  return (
    <span className="flex flex-wrap gap-2" data-withdrawal-check>
      {notes.length === 0 ? (
        <Badge variant="success">{m.ok}</Badge>
      ) : (
        notes.map((note) => (
          <Badge key={note} variant="warning">
            {note}
          </Badge>
        ))
      )}
    </span>
  );
}
