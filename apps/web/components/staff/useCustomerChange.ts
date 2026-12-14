"use client";

import { useState } from "react";
import { api, messageOf } from "@/lib/api";
import type { StaffCustomer } from "@/lib/view";
import { useStaff } from "./StaffData";

/**
 * One change to one customer from a button: sends it, shows the customer the server answers
 * with at once, and reads the list again. `busy` names the change under way, "" when idle.
 */
export function useCustomerChange(customerId: string) {
  const { putCustomer, refresh } = useStaff();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const change = async (name: string, body: Record<string, unknown>): Promise<boolean> => {
    setBusy(name);
    setError("");
    try {
      const out = await api<{ customer: StaffCustomer }>(`/api/staff/customers/${encodeURIComponent(customerId)}`, { method: "PATCH", body });
      putCustomer(out.customer);
      void refresh(true);
      return true;
    } catch (e) {
      setError(messageOf(e));
      void refresh(true); // a refusal often means this screen is out of date
      return false;
    } finally {
      setBusy("");
    }
  };

  return { busy, error, change };
}
