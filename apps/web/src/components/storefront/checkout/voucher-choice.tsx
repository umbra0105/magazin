"use client";

import { useState } from "react";
import { StoreButton } from "@ecom/ui";
import { getStoreMessages } from "@/messages/store";
import { FIELD } from "./fields";

const m = getStoreMessages().storefront.checkout.voucher;

/**
 * «Ai un voucher cadou?» (Faza 15c). Codul se verifică doar pe server; aici stă cât îl scrie clientul. Cu puncte alese, câmpul
 * se închide, cu explicație și cu buton pentru a trece de la puncte la voucher (pe aceeași comandă e fie una, fie alta).
 */
export function VoucherChoice(props: {
  id: string;
  appliedText: string | null;
  errorText: string | null;
  pointsChosen: boolean;
  pending: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
  onDropPoints: () => void;
}) {
  const { id } = props;
  const [code, setCode] = useState("");
  const [missing, setMissing] = useState(false);
  const error = missing ? m.empty : props.errorText;

  const apply = () => {
    const value = code.trim();
    if (value === "") {
      setMissing(true);
      document.getElementById(id)?.focus();
      return;
    }
    setMissing(false);
    props.onApply(value);
  };

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-3 rounded-card border border-line-control px-4 py-3"
      data-voucher-choice
    >
      <legend className="px-1 font-semibold">{m.title}</legend>
      <p id={`${id}-help`} className="text-sm text-ink-secondary">
        {m.help}
      </p>
      {props.pointsChosen ? (
        <div className="flex flex-col items-start gap-2" data-voucher-blocked>
          <p className="text-sm">{m.blockedByPoints}</p>
          <StoreButton type="button" variant="secondary" onClick={props.onDropPoints}>
            {m.dropPoints}
          </StoreButton>
        </div>
      ) : props.appliedText ? (
        <div className="flex flex-col items-start gap-2">
          <p className="font-medium" role="status" data-voucher-applied>
            {props.appliedText}
          </p>
          <StoreButton
            type="button"
            variant="secondary"
            onClick={() => {
              setCode("");
              props.onRemove();
            }}
            data-voucher-remove
          >
            {m.remove}
          </StoreButton>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={id} className="text-sm font-medium">
            {m.codeLabel}
          </label>
          <div className="flex min-w-0 flex-wrap gap-2">
            <input
              id={id}
              type="text"
              name="voucherCode"
              value={code}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error ${id}-help` : `${id}-help`}
              onChange={(event) => {
                setMissing(false);
                setCode(event.target.value);
              }}
              onKeyDown={(event) => {
                // Enter aplică voucherul; nu trimite formularul de comandă
                if (event.key !== "Enter") return;
                event.preventDefault();
                apply();
              }}
              className={`${FIELD} flex-1 basis-56 uppercase`}
            />
            <StoreButton
              type="button"
              variant="secondary"
              onClick={apply}
              disabled={props.pending}
              data-voucher-apply
            >
              {props.pending ? m.applying : m.apply}
            </StoreButton>
          </div>
          {error ? (
            <p
              id={`${id}-error`}
              role="alert"
              className="text-sm text-tone-problem-fg"
              data-voucher-error
            >
              {error}
            </p>
          ) : null}
        </div>
      )}
    </fieldset>
  );
}
