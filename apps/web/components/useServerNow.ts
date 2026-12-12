"use client";

import { useEffect, useState } from "react";
import { serverClock } from "@/lib/time";

/**
 * The current time by the server's clock, updated every second and the moment the page
 * comes back to the front. `serverNowIso` is the time the server put in its last reply;
 * pass a newer one whenever a reply arrives and the clock is set again.
 */
export function useServerNow(serverNowIso: string): number {
  const [now, setNow] = useState(() => Date.parse(serverNowIso));

  useEffect(() => {
    const clock = serverClock(serverNowIso, Date.now());
    const update = () => setNow(clock(Date.now()));
    update();
    const tick = setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
      window.removeEventListener("focus", update);
    };
  }, [serverNowIso]);

  return now;
}
