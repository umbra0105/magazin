import type { WithdrawalFieldCode } from "@ecom/core";

/** Starea formularului de retragere, între acțiunea de pe server și componenta client. */
export interface WithdrawalValues {
  name: string;
  orderRef: string;
  email: string;
  items: string;
}

export type WithdrawalState =
  | {
      step: "edit";
      values: WithdrawalValues;
      clientKey: string;
      errors: Partial<Record<string, WithdrawalFieldCode>>;
    }
  | { step: "review"; values: WithdrawalValues; clientKey: string; problem?: "limited" | "failed" }
  | {
      step: "done";
      values: WithdrawalValues;
      clientKey: string;
      number: number;
      submittedAt: string;
    };
