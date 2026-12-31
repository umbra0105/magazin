"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import { setSafetyBuffer } from "@/app/(admin)/admin/produse/stoc/actions";
import type { ProductActionFailure } from "@/lib/product-action-support";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.inventory;

export interface SafetyBufferTarget {
  variantId: string;
  warehouseId: string;
  /** Produs și variantă, pentru titlu și pentru cititoarele de ecran */
  name: string;
  unitSymbol: string;
  /** Tamponul de acum, formatat; gol = fără tampon */
  current: string;
}

function errorText(result: ProductActionFailure): string {
  const errors = m.buffer.errors as unknown as Record<string, string | undefined>;
  return errors[result.code] ?? result.message ?? m.buffer.errors.generic;
}

/** Butonul «Tampon» al unei variante gestionate și dialogul lui. Apare doar cu `inventory.write`. */
export function SafetyBufferButton({
  target,
  labelled = false,
}: {
  target: SafetyBufferTarget;
  /** Cu text lângă pictogramă (foaia de pe telefon) */
  labelled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size={labelled ? "sm" : "icon"}
        aria-label={m.buffer.aria(target.name)}
        title={m.buffer.button}
        onClick={() => setOpen(true)}
      >
        <ShieldCheck aria-hidden="true" className="h-4 w-4" />
        {labelled && <span className="ml-1">{m.buffer.button}</span>}
      </Button>
      {open && <SafetyBufferForm target={target} onClose={() => setOpen(false)} />}
    </>
  );
}

function SafetyBufferForm({
  target,
  onClose,
}: {
  target: SafetyBufferTarget;
  onClose: () => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState(target.current);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const text = m.buffer;

  // lista se reîmprospătează la închidere, ca dialogul (copilul rândului) să nu dispară înainte de confirmare
  const close = () => {
    onClose();
    if (saved) router.refresh();
  };

  const submit = () => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await setSafetyBuffer({
          variantId: target.variantId,
          warehouseId: target.warehouseId,
          quantity: value,
        });
        if (result.ok) {
          setSaved(
            result.before === result.after
              ? text.unchanged
              : text.saved(target.name, `${result.after} ${target.unitSymbol}`),
          );
        } else {
          setProblem(errorText(result));
          document.getElementById("buffer-value")?.focus();
        }
      } catch {
        setProblem(text.errors.generic);
      }
    });
  };

  return (
    <Dialog
      open
      onClose={close}
      title={text.title(target.name)}
      closeLabel={text.close}
      className="max-w-md"
    >
      {saved ? (
        <div className="flex flex-col gap-4">
          <p
            role="status"
            data-saved
            className="rounded-md border border-success/50 bg-success/10 p-3 text-sm"
          >
            {saved}
          </p>
          <div className="flex justify-end">
            <Button type="button" onClick={close}>
              {text.close}
            </Button>
          </div>
        </div>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <UntilActive>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="buffer-value">{text.label(target.unitSymbol)}</Label>
              <Input
                id="buffer-value"
                inputMode="decimal"
                autoComplete="off"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                {...(problem && { "aria-invalid": true as const })}
                aria-describedby={`buffer-help${problem ? " buffer-error" : ""}`}
              />
              <p id="buffer-help" className="text-xs text-muted-foreground">
                {text.help}
              </p>
            </div>
            {problem && (
              <p
                id="buffer-error"
                role="alert"
                data-problem
                className="rounded-md border border-danger p-3 text-sm text-danger"
              >
                {problem}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close}>
                {text.cancel}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? text.saving : text.save}
              </Button>
            </div>
          </UntilActive>
        </form>
      )}
    </Dialog>
  );
}
