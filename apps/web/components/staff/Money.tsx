import { Pill } from "@/components/ui";
import { baht } from "@/lib/labels";
import { paidOf } from "@/lib/orderPay";
import { paymentOf } from "@/lib/staffList";
import type { StaffCustomer } from "@/lib/view";

/** Where the money at the booth stands: what is still expected, or what was saved. */
export function Money({ c }: { c: StaffCustomer }) {
  const slip = c.pay_status === "waiting" ? <Pill tone="gold">Slip to check · {baht(c.pay_amount)}</Pill> : null;
  return (
    <>
      <MoneyState c={c} />
      {slip}
    </>
  );
}

function MoneyState({ c }: { c: StaffCustomer }) {
  const pay = paymentOf(c);
  if (pay.state === "paid") return <Pill tone="green">Paid {baht(paidOf(c))}</Pill>;
  if (pay.state === "part") return <Pill tone="red">Owes {baht(pay.owed)}</Pill>;
  if (pay.state === "unpaid" || c.status === "done") return <Pill tone="red">Not paid · {baht(pay.owed)}</Pill>;
  return <span className="text-xs text-[var(--tasa-muted)]">To collect {baht(pay.owed)}</span>;
}
