"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, messageOf } from "@/lib/api";
import type { StaffCustomer, StaffView } from "@/lib/view";

export type StaffData = StaffView & { viewer: string };

type Ctx = {
  data: StaffData | null;
  error: string;
  /** The server's clock, kept ticking, so countdowns and "late" flags do not depend on the phone's clock. */
  now: number;
  loadedAt: number;
  /** Reads the list again. `fresh` skips the server's 5-second copy; use it after changing something. */
  refresh: (fresh?: boolean) => Promise<void>;
  /** Shows a customer the server just returned, before the next full refresh lands. */
  putCustomer: (customer: StaffCustomer) => void;
};

const StaffContext = createContext<Ctx | null>(null);
const POLL_MS = 20_000;

export function StaffDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StaffData | null>(null);
  const [error, setError] = useState("");
  const [skew, setSkew] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const [loadedAt, setLoadedAt] = useState(0);
  const latest = useRef(0);

  const refresh = useCallback(async (fresh = false) => {
    const mine = ++latest.current;
    try {
      const next = await api<StaffData>(`/api/staff/data${fresh ? "?fresh=1" : ""}`);
      if (mine !== latest.current) return; // a newer read has started; drop this one
      setData(next);
      setSkew(Date.parse(next.now) - Date.now());
      setLoadedAt(Date.now());
      setError("");
    } catch (e) {
      if (mine === latest.current) setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const clock = setInterval(() => setTick(Date.now()), 10_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const putCustomer = useCallback((customer: StaffCustomer) => {
    setData((d) => (d ? { ...d, customers: d.customers.some((c) => c.id === customer.id) ? d.customers.map((c) => (c.id === customer.id ? customer : c)) : [...d.customers, customer] } : d));
  }, []);

  return <StaffContext.Provider value={{ data, error, now: tick + skew, loadedAt, refresh, putCustomer }}>{children}</StaffContext.Provider>;
}

export function useStaff(): Ctx {
  const ctx = useContext(StaffContext);
  if (!ctx) throw new Error("useStaff must be used inside StaffDataProvider");
  return ctx;
}
