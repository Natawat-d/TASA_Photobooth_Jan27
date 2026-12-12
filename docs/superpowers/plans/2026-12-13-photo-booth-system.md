# TASA Snap Studio booking system Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Next.js app on Vercel that takes a student from Google sign-in to a confirmed, paid photo-booth slot, and gives staff a console to run the day, with a Google Sheet as the only database.

**Architecture:** A single App Router app in `apps/web`. All Google Sheets traffic goes through one low-level module (`lib/sheets.ts`); a store layer maps rows to typed records by header name and caches one batched snapshot; pure modules hold the booking, slip and pricing rules; route handlers under `/api` are the only writers. Sessions are signed cookies from Auth.js.

**Tech Stack:** Next.js 16, React 19, TypeScript 5, Tailwind 4, Auth.js (`next-auth@beta`) with Google, `google-auth-library` + `fetch` for Sheets and Drive, `nodemailer` (Gmail), `qrcode`, `zod`, `vitest`.

**Spec:** `docs/superpowers/specs/2026-12-13-photo-booth-system-design.md`

## Global Constraints

- Every sheet write uses `valueInputOption=RAW`. Every tab is formatted as plain text.
- A cell holds at most 50,000 characters. Slip base64 is split into pieces of at most 50,000.
- Rows are found by ID in a fresh read immediately before each write. Columns are found by header name, never by position.
- Times are written as Bangkok-time ISO text (`2027-01-20T08:30:00+07:00`). Slot dates are `YYYY-MM-DD`, slot times `HH:MM`.
- Reads go through one cached snapshot (5 s). Decisions about who holds a slot use a fresh read.
- No second database. Sessions are cookies.
- A student request is answered from the session email only. Staff routes check the session email against the `Staff` tab on the server.
- Base package 299 ฿, deposit 100 ฿, hold 15 minutes, minimal frame 60 ฿, luxury frame 80 ฿, extra print 40 ฿. All are rows in `Settings`.
- The GitHub repository is public: no secret, spreadsheet ID or personal email in any tracked file.
- Tab names take the prefix in `SHEETS_TAB_PREFIX`, so tests run against `test_*` tabs.

## Review Focus

1. Two students submit the same slot at the same moment → exactly one holds it, the other is told it was taken (Task 3 test).
2. A hold runs out, then its owner uploads a slip → refused, and the slot is free for others (Task 3 test).
3. A person sorts the sheet or inserts a column → the next write still lands on the right record (Task 2 test).
4. A value like `0812345678` or `=1+1` typed by a student → stored and shown exactly as typed (Task 2 test).
5. A slip that is not a JPEG, or larger than the cap → refused before anything is written (Task 3 test).

## File Structure

```
apps/web/
  auth.ts                     Auth.js config: Google, plus a dev-only email sign-in
  lib/env.ts                  reads and validates environment variables
  lib/time.ts                 Bangkok time, date and slot-time parsing and formatting
  lib/google.ts               service-account token + authorised fetch
  lib/sheets.ts               SheetsApi interface + REST implementation (batchGet, append, updateCells)
  lib/schema.ts               tab names, column keys, header mapping
  lib/settings.ts             default settings and typed parsing
  lib/types.ts                Customer, Claim, Slot, Settings, Status
  lib/booking.ts              pure: isLive, winnerFor, liveClaimOf, slotStates, deriveStatus
  lib/slips.ts                pure: parseSlipUpload, chunkBase64, joinChunks
  lib/pricing.ts              pure: computeBalance
  lib/store.ts                snapshot cache, row lookup, record reads and writes
  lib/service.ts              use cases: register, bookSlot, releaseSlot, submitSlip, approve, reject, cancel, reserve, progress, saveOrder
  lib/session.ts              getUser, requireUser, requireStaff, apiUser, apiStaff
  lib/email.ts                Gmail transport, templates, dry-run
  lib/drive.ts                best-match customer folder under the parent folder
  lib/view.ts                 shapes records for the student and staff pages
  scripts/setup-sheet.ts      creates and seeds the tabs (idempotent)
  tests/fakeSheets.ts         in-memory SheetsApi
  tests/*.test.ts
  app/                        pages and route handlers (Task 4–6)
  components/                 client components (Task 5–6)
```

---

### Task 1: Project, time and pure rules

**Files:** `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`, `.env.example`, `lib/time.ts`, `lib/types.ts`, `lib/settings.ts`, `lib/booking.ts`, `lib/slips.ts`, `lib/pricing.ts`, `tests/{time,booking,slips,pricing}.test.ts`

**Produces:**
- `nowIso(): string`, `addMinutesIso(iso, n): string`, `normalizeTime(s): string | null` (`"8:30 AM"`, `"8:30"`, `"08:30"` → `"08:30"`), `formatTime("13:15") → "1:15 PM"`, `formatDay("2027-01-20") → "Wed 20 Jan"`
- `isLive(claim, nowMs): boolean` — `submitted` or `confirmed`, or `held` with `hold_until` in the future
- `winnerFor(claims, date, time, nowMs): Claim | null` — the live claim with the lowest `row`
- `liveClaimOf(claims, customerId, nowMs): Claim | null`
- `slotStates(slots, claims, nowMs): SlotState[]` with `state: "free" | "held" | "submitted" | "confirmed"`
- `deriveStatus(customer, claim, nowMs): Status`
- `parseSlipUpload(input: string): Buffer` (throws `SlipError`), `MAX_SLIP_BYTES = 300_000`, `chunkBase64(b64, size = 50_000): string[]`, `joinChunks(chunks): Buffer`
- `computeBalance(settings, order, depositPaid): { total, deposit, due, lines }` — `total = package + max(0, all_prints − free_prints) × extra print + frames + extra time + external print`

- [ ] Write the four test files with the spec's values (299/100 → due 199; 146,152 characters → 3 pieces; held claim past `hold_until` is not live; lowest row wins).
- [ ] Run `npx vitest run` → fails (modules missing).
- [ ] Implement the modules.
- [ ] Run `npx vitest run` → passes.

### Task 2: Sheets access and store

**Files:** `lib/env.ts`, `lib/google.ts`, `lib/sheets.ts`, `lib/schema.ts`, `lib/store.ts`, `tests/fakeSheets.ts`, `tests/store.test.ts`, `scripts/setup-sheet.ts`

**Produces:**
- `interface SheetsApi { batchGet(ranges: string[]): Promise<string[][][]>; append(tab: string, rows: string[][]): Promise<number>; updateCells(tab: string, row: number, cells: { col: number; value: string }[]): Promise<void> }`
- `setSheetsApi(api)` for tests; `tabName(key)` applies the prefix
- `loadSnapshot({ fresh? }): Promise<Snapshot>` — `{ settings, slots, staff: Set<string>, customers, claims }`, each record carrying its `row`
- `insertCustomer`, `patchCustomer(id, patch)`, `insertClaim`, `patchClaim(claimId, patch)`, `insertSlip(...)`, `readSlip(slipId): Promise<Buffer | null>`

- [ ] Tests with `FakeSheets`: a patch after the rows are reversed and a column is inserted still changes the right record; `0812345678` and `=1+1` round-trip unchanged; a second customer row with the same email is ignored.
- [ ] Implement, run tests.
- [ ] `scripts/setup-sheet.ts`: create missing tabs, write headers, format as text, freeze row 1, seed missing settings, slots and staff. Run it with `SHEETS_TAB_PREFIX=test_` against the real sheet and confirm the tabs exist.

### Task 3: Use cases

**Files:** `lib/service.ts`, `tests/service.test.ts`

**Produces:** `register`, `bookSlot(customerId, date, time, actor)` → `{ ok: true, claim } | { ok: false, reason: "taken" | "closed" | "locked" }`, `releaseSlot`, `submitSlip(customerId, upload)`, `approveClaim`, `rejectClaim(claimId, reason, actor)`, `cancelClaim`, `staffReserve`, `progress(customerId, action)`, `saveOrder`, `markPhotoEmailSent`

- [ ] Tests: the five Review Focus cases, plus approve → `confirmed`, reject keeps the slot and records the reason, changing slot releases the old claim.
- [ ] Implement, run tests.

### Task 4: Sign-in and API

**Files:** `auth.ts`, `lib/session.ts`, `lib/email.ts`, `lib/drive.ts`, `lib/view.ts`, `app/api/**/route.ts`

- [ ] Auth.js with Google when `AUTH_GOOGLE_ID` is set; an email-only provider when `NODE_ENV=development` and `DEV_LOGIN=1`.
- [ ] Student routes: `GET /api/me`, `POST /api/register`, `GET /api/slots`, `POST|DELETE /api/book`, `POST /api/slip`.
- [ ] Staff routes: `GET /api/staff/data`, `POST /api/staff/customers`, `PATCH /api/staff/customers/[id]`, `POST /api/staff/claims/[id]`, `POST /api/staff/reserve`, `GET /api/staff/slips/[id]`, `GET /api/staff/drive-folder`, `POST /api/staff/email`.
- [ ] Verify with `curl` against `test_*` tabs: a signed-out call returns 401, a student calling a staff route returns 403.

### Task 5: Student pages

**Files:** `app/layout.tsx`, `app/globals.css`, `app/page.tsx`, `app/signin/page.tsx`, `app/me/page.tsx`, `app/register/page.tsx`, `app/book/page.tsx`, `app/pay/page.tsx`, `app/pass/[code]/page.tsx`, `components/*`

- [ ] Build the pages in last time's look. The slip is shrunk in the browser to a JPEG at most 800 px on its long side.
- [ ] Walk the whole journey in the browser with the dev sign-in.

### Task 6: Staff console

**Files:** `app/staff/**`, `components/staff/*`

- [ ] Customers, Slips to check, Schedule and Today views, the order form and the email composer.
- [ ] Walk approve → check in → finish → email draft in the browser with email in dry-run.

### Task 7: Ship

- [ ] `npm run build`, `npx tsc --noEmit`, `npx vitest run` all clean.
- [ ] Run `scripts/setup-sheet.ts` against the real tabs, delete the `test_*` tabs.
- [ ] Create the Vercel project, set environment variables, deploy with the Vercel CLI, smoke-test the live site.
- [ ] Commit and push to `github.com/Natawat-d/TASA_Photobooth_Jan27`.
