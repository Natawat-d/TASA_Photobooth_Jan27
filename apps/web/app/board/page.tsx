import type { Metadata } from "next";
import { LiveBoard } from "@/components/booth/LiveBoard";
import { boardView } from "@/lib/board";
import { loadSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live queue · TASA Snap Studio" };

/**
 * The live queue board, for a big screen at the booth and for anyone's phone. No sign-in:
 * it shows queue numbers and stations only (see `boardView`).
 */
export default async function BoardPage() {
  return <LiveBoard initial={boardView(await loadSnapshot(), Date.now())} />;
}
