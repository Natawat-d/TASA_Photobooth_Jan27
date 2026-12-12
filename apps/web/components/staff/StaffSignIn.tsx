"use client";

import { useEffect, useState } from "react";
import { btn } from "@/components/ui";

/** A sign-in link that comes back to the exact staff page that was opened (e.g. from a scanned pass). */
export function StaffSignIn({ label = "Sign in", quiet = false }: { label?: string; quiet?: boolean }) {
  const [href, setHref] = useState("/signin?callbackUrl=%2Fstaff");
  useEffect(() => {
    setHref(`/signin?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, []);
  return (
    <a href={href} className={`${quiet ? btn.ghost : btn.navy} ${quiet ? "mt-3" : "mt-5"} w-full`}>
      {label}
    </a>
  );
}
