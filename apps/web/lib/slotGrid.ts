// The slot times `npm run setup-sheet` writes into an empty Slots tab. After that the Slots
// tab is the truth: the team adds, removes or closes rows there.

/** How long one slot is. */
export const SLOT_MINUTES = 20;

/** When the booth runs: a morning and an afternoon, with a lunch break. [start, end). */
export const SEED_BLOCKS: readonly (readonly [string, string])[] = [
  ["08:30", "11:50"],
  ["13:00", "17:20"],
];

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Every slot start in the blocks, `minutes` apart. A slot that would run past its block's end is not started. */
export function seedTimes(blocks: readonly (readonly [string, string])[], minutes: number): string[] {
  const out: string[] = [];
  if (!(minutes > 0)) return out;
  for (const [from, to] of blocks) {
    for (let t = toMinutes(from); t + minutes <= toMinutes(to); t += minutes) out.push(toTime(t));
  }
  return out;
}
