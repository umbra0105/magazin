"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Dialog } from "@ecom/ui";
import { confirmAppKeySavedAction, hideOnboardingAction } from "@/app/(admin)/admin/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.onboarding;

/** «Ascunde lista»: dialog de confirmare (fără `window.confirm`), apoi Panoul se reîncarcă fără card. Doar Owner. */
export function HideOnboardingButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const hide = () =>
    start(async () => {
      setFailed(false);
      try {
        await hideOnboardingAction({});
        setOpen(false);
        router.refresh();
      } catch {
        setFailed(true);
      }
    });

  return (
    <>
      <Button variant="outline" size="sm" data-onboarding-hide onClick={() => setOpen(true)}>
        {m.hide.button}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.hide.title}
        description={m.hide.body}
        closeLabel={m.hide.close}
      >
        {failed ? (
          <p role="alert" className="text-body text-tone-problem-fg">
            {m.hide.failed}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {m.hide.cancel}
          </Button>
          <Button disabled={pending} data-onboarding-hide-confirm onClick={hide}>
            {m.hide.confirm}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** «Am salvat-o»: confirmarea de mână a memento-ului pentru `APP_KEY`. Doar Owner. */
export function ConfirmAppKeyButton() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const confirm = () =>
    start(async () => {
      setFailed(false);
      try {
        await confirmAppKeySavedAction({});
        router.refresh();
      } catch {
        setFailed(true);
      }
    });

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        variant="outline"
        size="sm"
        data-onboarding-appkey
        disabled={pending}
        onClick={confirm}
      >
        {pending ? m.appKey.working : m.appKey.button}
      </Button>
      {failed ? (
        <p role="alert" className="text-label text-tone-problem-fg">
          {m.appKey.failed}
        </p>
      ) : null}
    </div>
  );
}
