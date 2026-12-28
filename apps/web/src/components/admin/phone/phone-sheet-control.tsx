"use client";

import { useState, type ReactNode } from "react";
import { BottomSheet, Button } from "@ecom/ui";
import { getMessages } from "@/messages";

const t = getMessages().admin.phone;

/**
 * Un control dintr-un rând de listă (câmp de editat sau mai multe butoane): pe calculator stă în rând; pe telefon rândul are un
 * singur buton, iar același control, cu aceleași acțiuni, se deschide într-un panou (docs/17 §3.1).
 */
export function PhoneSheetControl({
  label,
  title,
  trigger,
  closeOnAction = false,
  children,
}: {
  /** Numele butonului de pe telefon (și textul lui, fără `trigger`). */
  label: string;
  title: string;
  trigger?: ReactNode;
  /** Butoanele din panou deschid altceva (dialog, pagină): panoul se închide la apăsare. */
  closeOnAction?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="max-md:hidden">{children}</div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 min-w-11 text-link md:hidden"
        aria-haspopup="dialog"
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {trigger ?? label}
      </Button>
      {open && (
        <BottomSheet open onClose={() => setOpen(false)} title={title} closeLabel={t.close}>
          <div
            onClick={(event) => {
              if (closeOnAction && (event.target as HTMLElement).closest("button, a")) {
                setOpen(false);
              }
            }}
          >
            {children}
          </div>
        </BottomSheet>
      )}
    </>
  );
}
