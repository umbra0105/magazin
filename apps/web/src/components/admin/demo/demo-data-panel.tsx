"use client";

import { useState, useTransition } from "react";
import { Button, Dialog } from "@ecom/ui";
import { removeDemoDataAction } from "@/app/(admin)/admin/setari/date-demo/actions";
import { getMessages } from "@/messages";

const m = getMessages().install.demoScreen;

/** Butonul de ștergere cu confirmare; după ștergere arată rezultatul (ecranul dispare la următoarea navigare). */
export function DemoDataPanel() {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [pending, start] = useTransition();

  const remove = () =>
    start(async () => {
      setConfirming(false);
      setMessage(null);
      try {
        const result = await removeDemoDataAction({});
        if (!result.ok) return setMessage(result.busy ? m.busy : m.failed);
        const { deletedProducts, archivedProducts, deletedCategories, keptCategories } =
          result.removal;
        setRemoved(true);
        setMessage(m.result(deletedProducts, archivedProducts, deletedCategories, keptCategories));
      } catch {
        setMessage(m.failed);
      }
    });

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {!removed && (
        <Button className="self-start" disabled={pending} onClick={() => setConfirming(true)}>
          {m.remove}
        </Button>
      )}
      <p role="status" className="min-h-5 text-body" data-demo-result>
        {message ?? ""}
      </p>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={m.confirmTitle}
        description={m.confirmBody}
        closeLabel={m.close}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)}>
            {m.cancel}
          </Button>
          <Button onClick={remove}>{m.confirm}</Button>
        </div>
      </Dialog>
    </div>
  );
}
