// The money for the order at the booth: what staff saved, what was paid at the booth, what came
// in by PromptPay slips, and what is still owed. Pure: no sheet access.

import type { Customer, OrderSlipStatus, Status } from "./types";

type Money = Pick<Customer, "balance_paid" | "paid_transfer">;
type Saved = Money & Pick<Customer, "order_saved_at" | "balance_due">;

/**
 * The deposit the booking page takes off what is left to pay: an accepted one, or one whose
 * slip is being checked. Nothing for anyone who has not sent one: the deposit is not needed to
 * come, and they pay everything at the booth. Once staff save the order, only what staff
 * counted (an accepted deposit) is taken off, so the page agrees with "Still to pay".
 */
export function depositOff(o: { status: Status; estimateDeposit: number; productDeposit: number; saved: boolean }): { amount: number; state: "paid" | "checking" } | null {
  if (o.estimateDeposit > 0) return { amount: o.estimateDeposit, state: "paid" };
  if (!o.saved && o.status === "slip_submitted") return { amount: o.productDeposit, state: "checking" };
  return null;
}

/** Everything paid for the order: typed in at the booth, plus approved transfer slips. */
export function paidOf(c: Money): number {
  return c.balance_paid + c.paid_transfer;
}

/** What is still owed for the saved order. Nothing is asked for before staff save one. */
export function owedOf(c: Saved): number {
  if (!c.order_saved_at) return 0;
  return Math.max(0, c.balance_due - paidOf(c));
}

/** A cell of the `pay_status` column, read leniently. Anything else is treated as no slip. */
export function readOrderSlipStatus(cell: string): OrderSlipStatus {
  const s = cell.trim().toLowerCase();
  return s === "waiting" || s === "approved" || s === "rejected" ? s : "";
}

/** What the customer is told about paying for their order. */
export type OrderPayment = {
  /** Staff have saved an order: the amounts below are real, not an estimate. */
  saved: boolean;
  due: number;
  paid: number;
  owed: number;
  slip: OrderSlipStatus;
  /** What the latest slip should show. */
  slip_amount: number;
  /** Why the latest slip was not accepted. */
  reason: string;
};

export function orderPaymentOf(c: Saved & Pick<Customer, "pay_status" | "pay_amount" | "pay_reason">): OrderPayment {
  return {
    saved: Boolean(c.order_saved_at),
    due: c.order_saved_at ? c.balance_due : 0,
    paid: paidOf(c),
    owed: owedOf(c),
    slip: c.pay_status,
    slip_amount: c.pay_status ? c.pay_amount : 0,
    reason: c.pay_status === "rejected" ? c.pay_reason : "",
  };
}
