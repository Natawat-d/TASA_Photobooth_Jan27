# TASA Snap Studio booking system (January 2027): design

Date: 2026-12-13 · Status: awaiting the owner's approval · Nothing is built yet.

## 1. Why

TASA (Thai AIT Student Association) runs a paid photo booth at AIT graduation. In May 2026 it ran on
two Google Forms plus two small web apps. That worked, but:

- Two students could book the same time slot. The slot was only removed from the form after a submission.
- "Paid" only meant a slip file had been uploaded. Nobody was prompted to check it.
- Students picked their name from a dropdown, so anyone could book as anyone.
- Staff copied names by hand from the registration form into the slot form.
- The queue app called people in arrival order and ignored booked times.

The current TASA team's term has ended, so a new team will run the January 2027 booth. It must be
operable by people who did not build it, without code changes.

## 2. Goals

1. One website covers the whole journey: sign in with Google → register → pick a slot → pay the
   deposit → get confirmed → check in on the day → shoot → pay the balance → receive the photo link.
2. One Google Sheet is the only database. Staff can open it and read it.
3. A slot can never be confirmed for two people.
4. A staff console that does what last time's Dashboard did: customer lookup, slot schedule,
   on-the-day queue and order, and an auto-drafted photo-link email that staff review and send.
5. Dates, slots, prices, texts and the staff list are edited in the sheet, not in code.

Success for the owner: a student can go from sign-in to a confirmed slot on their phone without
contacting TASA, and on the day staff run the booth from one page.

## 3. Non-goals

- No online payment gateway. Payment stays PromptPay transfer plus a slip, checked by a person.
- Photos are not stored or shown in the app. They stay in Google Drive.
- No in-booth camera, photo upload or frame-picking screens (the old `Que_sys` had these).
- No import of May 2026 data.
- English-only interface (May's customers were mostly international students).
- No second database, cache service or file store. See constraint C7.

## 4. Anti-goals (it has failed if any of these happen)

- Two students both see the same slot as theirs.
- A student can see another student's details or payment slip.
- The app writes to the wrong row because someone sorted or edited the sheet.
- The sheet becomes too slow to open.
- A date or price change needs a developer.
- A secret is committed to the repository.

## 5. Constraints

Measured on 2026-12-13 against the real sheet unless marked otherwise.

- **C1. The database** is the Google Sheet "Database", owned by the owner's AIT account. Its ID is the
  `SPREADSHEET_ID` environment variable and is never committed (the repository is public).
  It started empty (one blank tab, `Sheet1`).
- **C2. Access** is through the project's Google service account, which has Editor on the sheet
  (write test passed). Its key is the `GOOGLE_SERVICE_ACCOUNT_BASE64` environment variable,
  copied from last time's Dashboard settings. The Google Cloud project that holds it belongs
  to the owner's personal Google account.
- **C3. A cell holds at most 50,000 characters** (50,000 accepted, 50,001 rejected with HTTP 400).
- **C4. Writes must use `valueInputOption: RAW`.** With `USER_ENTERED` the sheet rewrote
  `0012345` to `12345`, `=1+1` to `2` and `+abc/def` to `#NAME?`.
- **C5. Simultaneous appends do not lose rows.** 10 parallel `values.append` calls × 3 rounds
  saved 30 of 30 rows, in arrival order. A single write takes about 1–2 s; a read about 0.7 s.
- **C6. Read quota** (Google's documentation, not measured): 60 read requests per minute per
  user, and the service account counts as one user. Reads must be cached and batched on the server.
- **C7. Sheet only** is the owner's decision. Session state lives in a signed cookie, not a table
  in another store.
- **C8. The service account cannot create files in a personal Google Drive** (it has no storage
  quota). It can read folders that are shared with it.
- **C9. The sheet's time zone is `Etc/GMT`.** The app writes times as Bangkok-time text, so the
  sheet never converts them.
- **C10. Not yet in place:** the sheet is still readable by anyone with the link; the Vercel CLI
  is not logged in on the owner's Mac; no Google sign-in client exists for this app. See section 10.

## 6. Approaches

**Application shape**

| | Approach | Trade-off |
|---|---|---|
| A | **One new Next.js app** in `apps/web`: student pages and staff console together | One deployment, one sign-in, one sheet module. Larger single codebase. |
| B | Two apps, one for students and one for staff | Clean separation, but the sheet code and sign-in are duplicated and there are two deployments to configure. |
| C | Extend last time's `Dashboard` app | Reuses a deployed project, but it is wired to May's sheets and to Redis, and the owner asked for a new folder and a new sheet. |

Picked: **A**. The owner left the application shape to the builder; this is the builder's call.

**Stopping double booking with only a sheet**

| | Approach | Trade-off |
|---|---|---|
| 1 | **Append a claim row, then re-read; the highest live row wins** | Uses only the sheet. Relies on C5. The loser waits ~2 s and is told to pick again. |
| 2 | A lock in Redis or another store | Standard, but breaks C7. |
| 3 | Route writes through an Apps Script web app that uses `LockService` | Sheet-only, but adds a second runtime and deployment, and is slower. |

Picked: **1**.

## 7. What the owner decided

- Hosted on Vercel.
- The Google Sheet in C1 is the database.
- Payment slips are stored **in the sheet as base64 text**. Shrinking the image first is fine.
- Project folder `01_TASA/TASA_photobooth_jan27/`, with `apps/` for code and `input/` for the
  owner's materials.
- Students must **sign in with a Google account** to register.
- The base package costs **299 ฿**.
- Staff can check the customer list as they could last time.
- The photo-link email is auto-drafted and sent as it was last time.

## 8. The builder's calls (the owner can overrule any of these)

1. **Any Google account may sign in**, not only `@ait.asia`. Graduates lose their AIT mailbox, and
   last time TASA had to ask for a personal email. One registration per Google account.
2. **Staff also sign in with Google.** An account is staff if its email is listed in the sheet's
   `Staff` tab. This replaces last time's single shared username and password, so the new team can
   add and remove people themselves.
3. **Deposit stays 100 ฿**, credited toward the 299 ฿. Add-on prices start from May's values
   (minimal frame 60 ฿, luxury frame 80 ฿, extra 6×4 print 40 ฿). All are settings.
4. **Slot hold of 15 minutes.** Picking a slot holds it while the student pays and uploads the
   slip. No slip in time and the slot is free again.
5. **Automatic emails** when staff approve or reject a slip. The photo-link email is never sent
   automatically: it is drafted, then a person presses Send.
6. **QR pass.** A confirmed student has a pass page with a QR code. Staff scan it to check the
   student in. Staff can also check in from the customer list without the QR.
7. **Lateness is a staff decision.** The app shows how late someone is. It does not forfeit
   deposits by itself.
8. **Emails are sent from the same Gmail as last time**, using the credentials already in
   `Dashboard/.env.local` (`GMAIL_USER`, `GMAIL_APP_PASSWORD`).
9. **The look follows last time's Dashboard** (navy, red and cream; see `Dashboard/DESIGN.md`).
10. **Walk-ins.** Staff can add a customer who has no Google sign-in, as last time.
11. **Early-bird badge is optional.** A cut-off date in settings; blank means off.

## 9. How it works

### 9.1 The student's journey

```
Sign in with Google
  └─ Register        name, student ID, program, email for photos (prefilled with the
                     sign-in email), WhatsApp, frames and extra prints, notes, consent
      └─ Pick slot   day → list of free 10-minute slots → slot is HELD for 15 min
          └─ Pay     PromptPay QR + account name, amount 100 ฿ → upload slip (JPEG or PNG)
              └─ Waiting for TASA to check the slip
                  ├─ Approved → email + pass page with QR code
                  └─ Rejected (with a reason) → upload again
On the day: show pass → Checked in → "You're next" → Shooting → Done
Afterwards: email with the Google Drive link to the photos
```

A signed-in student always lands on one status page that shows where they are in this journey and
the single next thing to do. Before approval they can release their slot and pick another. After
approval, changes go through staff.

Status values for a customer: `registered`, `slot_held`, `slip_submitted`, `slip_rejected`,
`confirmed`, `arrived`, `shooting`, `done`, plus `cancelled` and `no_show`.

### 9.2 The staff console

Reached at `/staff`, for signed-in accounts listed in the `Staff` tab. Four views:

- **Customers.** Search by name or email, as last time, plus a full list filtered by day and
  status. Each customer opens to a card with contact details (WhatsApp with a copy button), the
  order, notes, slot and payment state, and badges as last time. From the card staff can view the
  slip, approve or reject it, edit the customer, move or cancel the slot, add a walk-in, and open
  the email draft.
- **Slips to check.** The customers waiting for approval, oldest first, with the slip image, the
  amount expected and Approve / Reject (reason).
- **Schedule.** Every slot for a chosen day: free, held, waiting for approval or confirmed, and
  who has it. Staff can reserve a free slot for someone who paid outside the site.
- **Today.** The running order for the day, in slot order. Staff move a customer through
  Checked in → Shooting → Done, or mark No-show. Finishing opens the order: all prints, free
  prints, luxury frames, minimal frames, extra time, external print, deposit paid and a note
  (the same fields as last time). The app works out the balance due from the prices in settings
  and records what was paid.

### 9.3 The photo-link email

Same behaviour as `Dashboard/app/dashboard/page.tsx` (`EmailComposer`) and `Dashboard/lib/drive.ts`:

- Opening the draft fills in **To** (the photo email and the sign-in email), **Subject**
  (`TASA-Snap-Studio - <name>`) and the **body** from a template.
- The app looks in a parent Google Drive folder for the sub-folder whose name best matches the
  customer's name, and puts its link in place of `[GG drive link]`. If none matches, staff paste a
  link. The draft warns while the placeholder is still there.
- Staff can edit everything, then press Send. The app records when it was sent and by whom.
- The subject, the body template and the parent folder ID are settings.

### 9.4 The sheet

One spreadsheet, these tabs. Row 1 is always a header in plain English. Exact columns are left to
the builder.

| Tab | One row per | Notes |
|---|---|---|
| `Settings` | setting (key, value, description) | Event name, prices, deposit, hold minutes, PromptPay account name, package description, email templates, Drive parent folder ID, early-bird cut-off. |
| `Slots` | day and time | With an "open" yes/no. The team adds or closes slots here. |
| `Staff` | staff email | Listed accounts get the staff console. |
| `Customers` | registration | Keyed by a generated ID and the sign-in email. Holds details, order, status, timestamps and the on-the-day order. |
| `Bookings` | slot claim | Append-only. See 9.5. |
| `Slips` | uploaded slip | See 9.6. |

Rules for every write:

- Use RAW mode (C4). Times are written as text in Bangkok time (C9).
- Find the row by its ID immediately before writing. Never trust a remembered row number, because
  a person may have sorted or inserted rows.
- Write only the cells that changed.

Rules for every read: go through one cached, batched loader on the server (C6). The steps in 9.5
that decide a winner must bypass the cache.

### 9.5 Booking a slot

1. The student picks a slot the app believes is free.
2. The app appends a claim row to `Bookings`: claim ID, customer ID, day, time, time claimed,
   status `held`.
3. The app re-reads `Bookings` without the cache and looks at the live claims for that day and
   time. A claim is live if it is `held` and younger than the hold time, or `submitted`, or
   `confirmed`.
4. The live claim highest in the sheet wins. If that is not this student's claim, the app marks
   theirs `lost` and tells them the slot was just taken.
5. Uploading a slip moves the claim to `submitted`, after re-checking that the claim is still
   live. If the hold ran out, the student picks again.
6. Staff approval moves it to `confirmed`. Cancelling or rejecting for good moves it to
   `cancelled`, which frees the slot.

Expired holds are worked out from timestamps when the sheet is read. No scheduled job is needed.
Staff reservations and moves use the same claim rows.

### 9.6 Payment slips

- The student's browser shrinks the image to a JPEG no wider or taller than 800 px before
  uploading. Sample slips came out at 52,000–146,000 base64 characters.
- The server accepts only a JPEG under a size cap, then splits the base64 text into pieces of at
  most 50,000 characters (C3) and writes one row in `Slips`: slip ID, customer ID, time, size,
  number of pieces, then the pieces in consecutive cells.
- Only staff pages can read a slip. They rebuild the image from the pieces.
- A re-upload adds a new row; the newest one is the current slip.

### 9.7 Sign-in and privacy

- Google sign-in for everyone. The session is a signed cookie (C7).
- Every student request is answered using the email in the session, never an ID from the URL, so
  a student can only reach their own record.
- Every staff page and staff API checks the session email against the `Staff` tab on the server.
- The pass QR code contains only a link with a random code. Opening it shows the pass to its
  owner, or the check-in action to staff, and nothing to anyone else.
- Registration asks for consent to store and use the details for the booth (PDPA), as TASA's
  other forms do.
- The sheet must be shared only with the team and the service account.

## 10. What the owner has to do

1. Change the sheet's General access from "Anyone with the link" to **Restricted**.
2. Run `vercel login` on the Mac.
3. Create a Google sign-in client (OAuth, type "Web application") in the same Google Cloud
   project as the service account, with the consent screen published, and the site's address added once the
   Vercel address is known. The owner did this before for the Mini Olympic app.
4. Create this event's Google Drive folder for photos and share it with the service account as
   Viewer.
5. Put the PromptPay QR image in `input/`, and give the account name shown after scanning.
6. Give the booth dates and slot times, what the 299 ฿ package includes, the prices for "extra
   time" and "external print", and the staff emails. Until then the app is seeded with May's
   slot times and placeholder dates.

## 11. Left to the builder

- Exact column layout and ID format.
- The sign-in library. A standard one (Auth.js with the Google provider and cookie sessions) is
  suggested over hand-written OAuth.
- How reads are cached, and the cache times.
- The QR library, the size cap for slips, component structure and tests.
- The Next.js and React versions. Last time's apps use Next.js 16, React 19, Tailwind 4 and
  `googleapis`.
- Whether `input/` is tracked in git. Secrets and the service-account key are never tracked.

## 12. Prior work to read

- `01_TASA/Dashboard/` — staff console, email composer, Drive folder matching, the look.
- `01_TASA/Que_sys/` — QR pass and the customer's live status page.
- `01_TASA/Form/photo-booth-form/Code.gs` — May's registration questions.
- `01_TASA/Form/22may-slot-form/Code.gs` — May's slot list, deposit wording and late policy.

## 13. Known risks

- **Speed.** Each sheet write takes 1–2 s, so actions feel slower than a normal site. Pages must
  show progress and must not allow a double submit.
- **Read quota** (C6). A burst of students polling their status could exceed it if caching is
  wrong.
- **People editing the sheet.** Deleting a column or renaming a header would break the app. The
  header row should be protected and the team told to use filter views, not sorting.
- **Google sign-in in "testing" mode** only admits listed test users. The consent screen must be
  published before launch.
- **Gmail's daily sending limit** (about 500 a day for a personal account) is far above expected
  volume, but a bulk resend could reach it.
