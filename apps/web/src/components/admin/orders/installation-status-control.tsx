"use client";

import { useState } from "react";
import { BottomSheet, Button } from "@ecom/ui";
import { InstallationStatusForm } from "@/components/admin/orders/order-panels";
import { getMessages } from "@/messages";

const t = getMessages().admin.orders;
const phone = getMessages().admin.phone;

/**
 * Starea instalării într-o listă: pe calculator formularul stă în rând; pe telefon lista nu are câmpuri de editat, deci același
 * formular se deschide într-un panou.
 */
export function InstallationStatusControl({
  number,
  ...form
}: {
  number: string;
  orderId: string;
  current: string;
  statuses: readonly { value: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="max-md:hidden">
        <InstallationStatusForm {...form} />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 text-link md:hidden"
        aria-haspopup="dialog"
        aria-label={`${t.detail.installation.change}: ${number}`}
        onClick={() => setOpen(true)}
      >
        {t.detail.installation.change}
      </Button>
      {open && (
        <BottomSheet open onClose={() => setOpen(false)} title={number} closeLabel={phone.close}>
          <InstallationStatusForm {...form} />
        </BottomSheet>
      )}
    </>
  );
}
