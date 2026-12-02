"use client";

import { Button, Dialog } from "@ecom/ui";

/** Confirmarea unei acțiuni de pericol, cu texte din mesaje (fără ferestre native). */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  cancelLabel,
  closeLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      closeLabel={closeLabel}
      className="max-w-lg"
    >
      <p className="text-body">{text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button type="button" variant="destructive" onClick={onConfirm} data-confirm>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
