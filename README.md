# TASA Snap Studio — photo booth booking (16–17 December 2026)

One website for the whole photo booth: students register, choose a session (in the studio
or outdoor), pick a 20-minute time slot, pay the deposit and get a QR pass; staff check slips, run the queue on the day and send the photo links.
On booth day every customer gets a queue number, staff see who is at which station, and a
public queue board shows which number is at the camera.

- Live site: https://tasa-photobooth.vercel.app
- Staff console: https://tasa-photobooth.vercel.app/staff
- Queue board for a screen at the booth (public, no sign-in): https://tasa-photobooth.vercel.app/board
- Database: one Google Sheet. There is no other database.
- Team manual, with pictures of every screen: [docs/manual/README.md](docs/manual/README.md)
  (the same manual as a PDF to print or send: [docs/manual/TASA-photo-booth-manual.pdf](docs/manual/TASA-photo-booth-manual.pdf)).
  Start there if you will work at the booth or check slips. This page is the reference for
  the organiser and for the person who maintains the code.

It replaces the two Google Forms, the queue page and the dashboard used in May 2026.

## How a booking works

1. The student signs in with a Google account and fills in the registration form. This does
   not keep a slot: until they book and pay the deposit they are shown as **No slot**. They
   can still come to the booth without a slot and pay everything there.
2. They choose a session (the studio session, or the outdoor session when it is open) and
   pick a free slot. The slot is held for 15 minutes.
3. They pay the deposit by PromptPay and upload the slip. The slot now waits for staff.
4. Staff open **Slips** in the staff console and approve or reject the slip.
   - Approved: the slot is confirmed and the student gets a **reference number**
     (`TS-482715`), on their page, on their pass and by email.
   - Rejected: the student gets an email with the reason. The slot stays theirs for 24 hours
     so they can upload again.
5. On the day the student gets a reminder email 20 to 45 minutes before the slot. At the
   booth they tell the staff their reference number, or show its QR code. Staff mark them
   arrived: they get a queue number and walk
   through the stations of the booth (at hand-over: check in, props and pose, photo, check
   out). Staff send them on from station to station, start and end the shoot, and record
   what they bought.
6. Afterwards staff send each customer the link to their photos from the staff console.

Two students can never get the same slot: when two people press the same slot at the same
moment, one gets it and the other is told it was just taken.

## Running the event from the Google Sheet

Everything the team needs to change is in the sheet. No code changes are needed.

| Tab | What it is | Who edits it |
| --- | --- | --- |
| **Settings** | Prices, event name, PromptPay details, email texts, open/closed | The team |
| **Slots** | One row per time slot: `date`, `time`, `open`, `product` | The team |
| **Staff** | Google accounts allowed into the staff console | The team |
| **Customers** | One row per person | The site only (change a person's details in the staff console) |
| **Bookings** | One row per slot claim, with its status | The site only |
| **Slips** | Payment slip images stored as text | The site only |
| **Choices** | The props and poses customers can choose, with their pictures stored as text | The site only (use **Props** in the staff console) |
| **Queue** | One line per person per booth day: the order of the queue numbers | The site only |
| **Stations** | The stations of the booth day and their order | The site only (use **Edit stations** in the staff console) |
| **Log**, **Sales**, **Stock** | Resets and new sessions; quick sales; stock received | The site only |
| **Bags** | One row per bag drop-off; its number (BG-001) comes from the row | The site only (use **Bags** in the staff console) |

Changes in the sheet show on the site within a few seconds. Before you change anything,
read the [rules for editing the sheet](#rules-for-editing-the-sheet).

### Settings tab

Change the `value` column only. Each row has a description next to it. The ones to check
before opening registration:

| Key | Meaning |
| --- | --- |
| `registration_open` | `yes` or `no`. `no` stops new registrations and bookings. |
| `package_price` | Price of the studio session in baht (299). |
| `package_description` | What the studio session includes. Students see this text. |
| `deposit_amount` | Deposit paid when booking a studio slot (100). It counts toward the price. |
| `outdoor_open` | `yes` or `no` (`no`). `yes` lets students book the outdoor session: the slots whose `product` is `outdoor`. |
| `outdoor_price`, `outdoor_deposit`, `outdoor_description` | The outdoor session's price (299), its deposit (100) and what it includes. Set them before you open it. |
| `outdoor_included_prints` | Free printed photos the outdoor session includes (1 since 16 Dec 2026). An order for an outdoor customer starts with this many free prints; `included_prints` (1) is the studio's. An Early Bird gets `early_bird_prints` (2) instead. |
| `price_minimal_frame`, `price_luxury_frame`, `price_extra_print` | Add-on prices. |
| `price_extra_time`, `price_external_print` | Booth-day extras. A price is 0 until you set it. |
| `promptpay_account_name` | The account name students should see after scanning the QR. |
| `promptpay_qr_image` | Address of the PromptPay QR picture. Blank hides the QR. |
| `contact` | How students reach TASA (WhatsApp, LINE). Shown on the site. |
| `early_bird_cutoff` | Deposits sent up to this time get the Early Bird offer, once staff accept the slip. Registering alone does not count. Blank turns it off. |
| `full_price_days` | Days on which booking a slot costs the full price (session + add-ons asked for) instead of the deposit, e.g. `2026-12-17` (several: comma between). Blank: none. |
| `early_bird_offer` | What Early Bird customers get, in words (`2 free printed photos`). Students see it with the last moment to pay. Blank hides the note. |
| `early_bird_prints` | Free 6x4 prints an Early Bird gets (2), put in the order at check-in in place of `included_prints`. |
| `drive_parent_folder_id` | The Google Drive folder of photos, shared with the service account as **Editor**: at check-in the site makes `[queue number]-[name]` in its day folder for each session. |
| `reminder_minutes` | A reminder email goes out about this many minutes before a confirmed slot (30). `0` sends none. |
| `shoot_minutes`, `outdoor_shoot_minutes` | Length of one studio shoot (10) and one outdoor shoot (20) in minutes. **Booth day** counts down from it. |
| `extra_time_minutes` | One unit of extra time, in minutes (5). At **Done**, a shoot that ran over gets one unit per started block over, in whole minutes (14 over: 3), unless the order already has more (`extraTimeUnits` in `lib/products.ts`, used in `progress`). 0: off. |
| `board_open` | `yes` shows the public queue board at `/board`; `no` switches it off. |
| `board_names` | `no`: the queue board shows queue numbers only. `yes`: it also shows first names. |
| `bag_open`, `bag_price`, `bag_disclaimer` | Bag drop-off: `yes` lets customers ask for it; the price of one bag, any size (50); the note they tick ("TASA is not responsible for any damage to or loss of items left at the bag drop-off."). |
| `email_…` | The texts of the four emails (approved, rejected, reminder, photos). Words in `{braces}` are filled in by the site; `{product}` becomes "Studio session" or "Outdoor session", `{ref}` the reference number. |

**Typing the values.**

- Prices and other numbers are plain digits with no commas: `1299`, not `1,299`, `฿1299`
  or `1299 baht`. If the site cannot read a number it uses its built-in value instead (299
  for the package price, for example) and shows no warning, so look at the prices on the
  site after you change them.
- `early_bird_cutoff` is a full date and time that ends with `+07:00` (Bangkok time), for
  example `2027-01-10T23:59:59+07:00`. Without the `+07:00` at the end the site does not
  read it as Bangkok time.

**PromptPay QR.** `promptpay_qr_image` must be the address of the picture file itself. A
Google Drive *sharing* link (the one the Share button gives you) opens a Drive page, not
the picture, so it does not work. Use one of these:

- **Put the picture in the site.** Save it in `apps/web/public/` (create the folder if it
  is not there), for example as `promptpay.jpg`. The setting is then `/promptpay.jpg`.
  The site must be deployed again, so this needs the person who maintains the code. This
  repository is public, so the picture becomes public too — that is fine for a PromptPay
  QR, which is shown to every customer anyway.
- **A direct address of an image file:** one that shows only the picture when you open it
  in a browser.
- **A file on Google Drive.** Share the file as *Anyone with the link*, then use
  `https://lh3.googleusercontent.com/d/FILE_ID`, where `FILE_ID` is the long code in the
  file's sharing link.

Afterwards open the pay page once (make a test booking up to the payment step) and check
that the picture shows. If the setting is blank, students see no QR and are told to ask
TASA for it.

### Slots tab

One row per slot: `date`, `time`, `open` (`yes` or `no`) and `product` (`studio` or
`outdoor`; an empty cell means `studio`).

- Type the date exactly like `2026-12-16` and the time like `08:30` (24-hour).
- The site does not fix how long a slot is: a slot is a row. The set-up script writes slots
  20 minutes apart, 08:30 to 11:30 and 13:00 to 17:00, 23 a day for each session.
- The same day and time may be there once for `studio` and once for `outdoor`: these are two
  slots, and two people can book that time, one in each session.
- A row the site cannot read is skipped without any warning: a date or time typed another
  way, or a `product` that is not `studio`, `outdoor` or empty. When one session, day and
  time is typed twice, the first row counts. After you edit slots, open **Schedule** in the
  staff console and check that every slot of both sessions is there.
- To write the whole grid again, see [Change the slots](#change-the-slots).
- Add a row to add a slot. Delete a row only if nobody has booked it.
- Set `open` to `no` to hide a slot from students. Staff can still put someone in it. A day
  whose slots are all `no` is left out of the students' slot picker: that is how a staff
  rehearsal day works (15 Dec 2026 had one).

### Staff tab

One row per staff member: the email of their Google account, and a name. Anyone listed here
can see every customer's details and payment slip, so keep the list short and remove people
when they leave the team.

### Rules for editing the sheet

The site writes to **Customers**, **Bookings**, **Slips**, **Choices**, **Queue**,
**Stations**, **Sales**, **Stock** and **Bags** while people are booking and while the booth runs. It looks up a row and then
writes to that row. If the rows move in that instant, the write lands on the wrong row: a
sort at the wrong moment can put one person's booking on another person's row. So, in these
tabs:

- **Never sort, insert or delete rows, and never move columns, while the site is in use.**
- To look at the data sorted or filtered, use **Data → Filter views → Create new filter
  view**. A filter view changes only what you see, not the sheet. The ordinary sort and
  filter change the sheet itself, for everyone: do not use them here.
- Do not change what the site has written, above all `id`, `claim_id`, `slip_id`,
  `pass_code` and `status`. To fix a customer's details, use the staff console:
  **Customers** → open the person → **Edit details**.
- To free a slot, cancel the booking in the staff console (see
  [Freeing a slot](#the-staff-console) below). Never delete the row.
- You may add your own columns, but only to the **right** of the existing ones, never to
  the left or in between.

In every tab:

- Keep row 1 (the headers) as it is.
- The sheet shows a warning when someone tries to change Customers, Bookings, Slips,
  Choices, Queue or Stations, or row 1 of the other tabs. The warning is there on purpose.
  If you did not mean to change anything, cancel.
- A queue number is the place of a person's line among that day's lines in **Queue**.
  Deleting or moving a line there renumbers everyone after it.
- Keep the sheet's sharing set to **Restricted**. It holds names, phone numbers and payment
  slips. Share it only with the team and with the service account (as Editor).

## The staff console

There are two ways to sign in at `/staff`:

- **The staff username and password.** One shared pair for the whole team, handy for the
  booth phone and for helpers. It is not kept in the sheet: the previous team hands it over.
  Whatever is done with it is recorded as `<username> (staff login)`, so you cannot tell which
  person it was.
- **A Google account listed in the Staff tab.** Each person signs in as themselves, and the
  sheet records who approved a slip or sent an email.

After 8 wrong tries from one internet connection, that connection has to wait 10 minutes,
whoever made the tries. Everyone on the same Wi-Fi counts as one connection, so a few people
mistyping at the booth can lock the password sign-in for all of them. People who are already
signed in are not affected, and a Google account in the Staff tab still works: put at least
the organisers in the Staff tab so there is always a second way in.

This limit only slows guessing down (each server counts for itself). What keeps strangers
out is the password, so it must be long and random: let a computer make it, for example with
`openssl rand -hex 10`, and never use words, names or the year.

**Changing the password** signs out everyone who used the old one, at once. Change it when
someone leaves the team and after the event (the maintainer does it: see `STAFF_PASSWORD`
under *Environment variables*). Older deployments keep the password they were built with.
They are closed to outsiders by Vercel's Deployment Protection (Project → Settings →
Deployment Protection, "Standard Protection"): leave that on, or delete the older
deployments after changing the password.

- **Customers** — search by name, email, phone or student ID. Open a person to see their
  slot, slip, order and pass; edit their details; put them in a slot; add a walk-in.
- **Slips** — slips waiting to be checked: deposit slips, earliest slot first, and slips for
  the rest of an order. Approve or reject with a reason.
- **Schedule** — every slot of each day and who has it, for the studio or the outdoor session.
- **Booth day** — the day's queue, updated by itself about every 20 seconds: who is
  shooting now and how many minutes are left, who is next, who has not come and must be
  phoned (with phone and WhatsApp links), and for every booking what they asked for, whether
  the deposit and the balance are paid, and whether the photos are sent. One-tap buttons
  move people on. Scanning a student's QR code with a phone camera opens that customer.
- **Stations** — the same day as a board: one column per station, one card per customer,
  with the buttons of that station (check in, choose props and pose, start and end the
  shoot, take the payment, send the photo email) and **Next** / **Back** to send people from
  station to station. **Edit stations** adds, renames, reorders and removes stations.
- **Props** — the props and poses customers can choose, each with a picture.
- **Bags** — the bag drop-off desk: check slips (or take cash), note when bags are left and
  given back. Each drop-off gets its number (BG-001) when it is paid.
- **Sales** — the day's money, what was sold, stock left, what each day has reserved, the
  stock log, quick sales, and downloads of every record as CSV files for Excel. **Tests** —
  test accounts and the rehearsal day's own sales.

**The deposit.** The deposit keeps a time slot; it is not needed to come. Anyone can be
checked in, paid or not: someone without an approved deposit has no fixed time and pays
everything at the booth. (Until 14 Dec 2026 the site refused to check in people without a
deposit; the owner changed their mind the same day.) A deposit counts as paid when staff
approve the slip, press **The deposit is paid…** on a held slot, or give a slot with "The
deposit is already paid" ticked.

Paying brings two things:

- **The reference number**, `TS-` and six digits, in the `ref_no` column of **Bookings**. It
  stays the same when staff move the booking to another slot. Staff find the customer by
  typing it in the search box of **Customers** (with or without `TS-`), or by scanning the QR
  code, which opens `/staff?ref=TS-…`. It is not a secret: check the name as well.
- **Early Bird**, when the deposit was sent by `early_bird_cutoff`. The site goes by the
  moment the slip arrived (`deposit_at` in **Bookings**), not by when staff checked it. After
  a rejected slip, the new slip's time counts. At check-in an Early Bird's order starts with `early_bird_prints` (2) free prints; everyone else's with the session's `included_prints` (1 for both sessions on the real sheet since 16 Dec 2026).

**The rest of the order.** Before the booth, a student's booking page shows an estimate from
the add-ons they asked for. Once staff press **Save order** in **Order & payment**, the page
shows that order instead: the lines, the deposit, what was paid and what is still to pay.
While something is owed, the booking page and the pass offer **Pay … ฿ by PromptPay**
(`/pay/order`): the student pays by the same PromptPay QR and uploads a slip. It waits under
**Slips for the order** on the Slips tab and on the customer's card, with the amount it should
show. Approving adds that amount to `paid_transfer`; rejecting shows the reason to the
student, who can send another. No email goes out for these slips. Money typed in **Paid at
the booth** (`balance_paid`) and approved slips (`paid_transfer`) are kept apart, so saving
the order again never wipes a transfer. The columns in **Customers**: `pay_slip_id`,
`pay_amount` (what the slip should show: what was owed when it was sent), `pay_status`
(`waiting`, `approved` or `rejected`), `pay_sent_at`, `pay_reason`, `pay_decided_by`,
`pay_decided_at` and `paid_transfer`. The picture is a row in **Slips** whose `slip_id` starts
with `P-` and whose `claim_id` is `order`.

**Sessions (coming again).** On screen each visit is a **session** (in the sheet: `round`).
A session is not a new customer: it is one more row in **Customers** for the same person,
with `round` 2 (3, …) and `round_of` holding the id of their first row, a pass code of its own,
and its own booking, deposit, queue number, order and payment. First rows leave `round` empty
or 1. The customer books another session from their page (**Book another session**, not
checked in: they choose Studio (indoor) or Outdoor, then pick a time and pay its deposit), or
staff press **New session…** on a card at the booth (checked in at once, Studio or Outdoor
chosen in the same box). The choice is the row's `product` (`studio`/`outdoor`); a session
without a slot is priced, routed to its camera and shown by it, and a booked slot's own
session wins over it (`sessionProduct` in `lib/products.ts`). Either way the session before must be done and settled (order
saved, nothing owed, no slip waiting). Sign-in, the booking page and an open pass follow the
latest session; a second registration row without `round_of` is still ignored, and if the same
session is started twice at once the first row counts. **Reset status…** clears check-in,
shoot, station, no-show, the saved order and the cash typed in; a slip the customer attached
(`pay_*`, `paid_transfer`) stays. Resets and new sessions are written to the **Log** tab (`at`,
`actor`, `customer_id`, `name`, `round`, `action`, `before`), which the site never reads.

**Staff-given slots.** A slot staff give without "The deposit is already paid" is confirmed
with no deposit time (`deposit_at` empty): booked like a walk-in, full price at the booth, no
Early Bird, nothing to run out. Everywhere, a deposit counts as paid only when the booking is
confirmed **and** has a `deposit_at`.

**Sales and stock (POS).** The staff **Sales** tab adds up each day (and all days): deposits
accepted, session money typed in and paid by slip, and quick sales; it counts stock of minimal
frames, luxury frames and 6x4 paper (received in the **Stock** tab, used by the saved orders of
checked-in customers and by quick sales; each print uses a sheet, free ones too), and records quick sales in the **Sales** tab
(`sale_id`, `at`, `by`, the four item counts, `total`, `method` cash/promptpay, `note`,
`void_at`, `void_by`; a void keeps the row). Withdrawn customers and test accounts are left out, and so is everything done on a day named in the
`test_days` setting (the rehearsal day, `2026-12-15`). Orders count from check-in; a deposit counts
on its slot's day. A quick sale can instead go **on the bill** of someone checked in today
(`POST /api/staff/pos/bill`, `addSaleToBill`): the items are added to that session's order
(`o_*` columns, `balance_due` recomputed, a "Quick sale: …" line in `o_note`, a `bill_sale` Log
line), so it is paid with the order and counted once, with no Sales row. The **Stock log** card
lists every Stock row, newest first (`pos.moves` in `/api/staff/data`). **Reserved for each day**
(`pos.reserved`, `reservedView` in `lib/view.ts`) adds up, for each day from today on, the
`savedOrder` of everyone booked that day (confirmed or submitted) who has not checked in, plus a
**No slot yet** row (registered, not checked in, no booked slot), and the stock left after them.
**Frames close when they run out** (`frameLimits` in `lib/view.ts`, checked in `register`): a
customer may ask for at most what they already count for plus that stock left (409
`frames_out`); keeping or lowering is always allowed, staff paths are not limited, and a frame
with no Stock row at all is not limited. `/api/me` sends `frames_left` for the form.
**Full-price days** (`full_price_days`; `amountToBook`, `paidAmountOf` in `lib/products.ts`): on
those days the amount to book a slot is the session price plus the add-ons in the registration
(frames, extra prints), shown as **Pay to book**. What a booking paid is frozen in the Bookings
column `deposit_amount` when the slip is sent or the payment recorded (`bookingAmount` in
`lib/service.ts`), moves with the booking, and is what the balance takes off. Blank
`deposit_amount` means the session's deposit, so bookings made before the column existed count
150. Staff see a day's slots in time order (`slots` sorted by date and time).
**Open or close a slot** (`POST /api/staff/slots`, `setSlotOpen` in `lib/service.ts`,
`writeSlotOpen` in `lib/store.ts`): staff write `yes`/`no` in the `open` cell of the first Slots
row for that session, day and time (found by header name), from the buttons on **Schedule**.
Bookings in the slot are untouched. Logged as `slot_closed`/`slot_opened`.

**Switch session** (`PATCH /api/book`, `switchSession` in `lib/service.ts`): the customer moves
their own booking (held, slip sent or confirmed; not after check-in) to the other session at the
same day and time. It runs `bookSlot` with `keep`, so the booking keeps its status, slip, paid
amount, reference, hold end and email/reminder marks. Refused (409) when the other session is
taken then (`taken`), the slot has started or the session is not on offer (`closed`), or what was
paid is more than the other session's price plus add-ons (`overpaid`). Logged as `session_change`.

**Downloads (CSV).** `GET /api/staff/export/<kind>` (staff only) returns one kind of record as a
CSV file for Excel: `orders` (one line per Customers row, with prints, `due`, paid and `owed`),
`bookings`, `quick_sales`, `stock`, `bags` and `log` (the Log tab as it is, read only for this).
Built in `lib/export.ts` from a fresh read of the sheet. The file starts with a byte-order mark
so Excel reads Thai and ฿; rows with a blank id are left out; text starting with `=`, `+`, `-`
or `@` gets a leading `'` so it cannot run as a formula. The buttons are at the bottom of the
**Sales** tab.

**Test accounts.** `test` = `yes` on every Customers row of a person (staff **Tests** tab or the
card) leaves them out of sales, stock and takings; a new session copies it.

**Bag drop-off.** A registered customer asks from their booking page (`POST /api/bag`: how many
bags, a phone number, and the tick on `bag_disclaimer`), pays by PromptPay and sends
the slip (`POST /api/slip` with `for: "bag"`), or pays cash at the desk. Staff work it on the
**Bags** tab (`PATCH /api/staff/bags/<id>`: approve/reject the slip, cash, received (with an
optional `photo`, a JPEG of the bags), photo (add or change it while the bags are held),
returned, cancel). The picture is kept in the Slips tab like a slip, with `claim_id` = the
`bag_id` and no `customer_id`, so it never counts against the customer's own slips. Paying gives the number `BG-` + the row number less one, zero-padded (row 2 is
`BG-001`): rows are only appended, so two desks never give the same number. One open drop-off per
person (`customer_id` is their first-session id). The **Bags** tab is read by position:
`bag_id`, `customer_id`, `name`, `phone`, `bags`, `photo_id`, `total`, `created_at`, `status`
(requested/waiting/rejected/paid/cancelled), `slip_id`, `slip_at`, `reason`, `method`,
`decided_by`, `decided_at`, `ref_no`, `dropped_at`, `dropped_by`, `returned_at`, `returned_by`,
`cancelled_at`, `cancelled_by`. A paid drop-off counts in the Sales tab on the day it was paid
(test accounts and test days left out). Rules in `lib/bags.ts`.

**Order opened at check-in.** **Arrived** (or Start/Done) on a session with no saved order saves
the default one: the package and the add-ons asked for, less a paid deposit. The customer's
phone and pass show it to pay at once; staff can still change it.

**Paying on the phone.** Whatever is owed for a saved order (at the **Payment** station before
the shoot, or extras at **Photo printing**) appears on the customer's booking page with the
PromptPay QR and the slip upload, and so does the pass (`POST /api/pass/<code>/slip`, keyed by
the pass code like the props choice); staff approve the slip on the Slips tab or the card.

**Two sessions.** A slot belongs to the studio session or to the outdoor session (the
`product` column of the Slots tab), and each session has its own price and deposit. The
studio session is always on offer; students see the outdoor session only while
`outdoor_open` is `yes`. Staff can give an outdoor slot at any time. One person has one
booking: picking a slot in the other session gives up the first one. A student who has
already sent a slip cannot change to a session whose deposit is different; staff can move
them, and the console then warns that the site will count the new session's deposit as paid
(the amount on a slip is not stored). An outdoor booking carries an **Outdoor** mark on the
staff screens and on the queue board; a studio booking carries none. Both sessions share the
add-on prices, the stations, the queue numbers and the emails.

**Queue numbers and stations.** Pressing **Arrived** gives the customer the next number of
that day (01, 02, …) and keeps them at the check-in desk (Register) until staff press **Next**. Nothing moves by
itself after that: staff press **Next**, **Start shoot**, **Done** and **Finish**. The
customer's pass shows their number, the station they are at and the next one, and lets them
choose props and a pose from the moment the booking is confirmed until the shoot starts.

**The queue board** (`/board`) is public and needs no sign-in: which number is at the camera
and about how long is left, who is next, who is at each station, and the next booked slots.
It carries no customer ids, emails or phone numbers; first names show only when
`board_names` is `yes`. It refreshes about every 5 seconds, and all screens share one
answer for about 4 seconds. The customer's booking page and pass ask every 5 seconds while on
screen. All of them are answered from the server's copy of the sheet, which is at most about 5
seconds old, so any number of open screens costs the sheet about one read every 5 seconds per
server, not one per screen.

**Stations are a list the team edits.** Each station has a `product` (column H of the Stations
tab): empty for both sessions, or `studio` / `outdoor`. A customer walks only the stations of
their own session (`routeFor` in `lib/stations.ts`); there may be one extra camera with
`product` `outdoor`, which the outdoor session uses instead of the main one. The site starts with four. The check-in desk is
always first, and it and the camera cannot be removed; there is one station each for props
and pose and for check-out; anything the team adds is a plain step. Removing a station
switches it off (it can be brought back), and is refused while people who checked in today
are at it. If the team offers no props or poses, they should remove the props station: the
site does not skip it by itself.

**Emails to customers.** Approving or rejecting a slip emails the customer, at both the
photo email they gave and the Google account they signed in with. If an email cannot be
sent, the decision still stands: the Slips page shows it in red under **Just decided**, and
the customer's card keeps a red notice with a **Send the email again** button until it goes
through. Tell the customer yourself in the meantime. The Bookings tab records what happened
in the `email_status` and `email_at` columns.

**Reminder emails.** Before a confirmed slot, the site emails the student the time, the
session and the link to their pass. A Vercel schedule (`reminders` in
`apps/web/vercel.json`) looks every 15 minutes, on the quarter hours, between 06:00 and
22:00 Bangkok time, and Vercel may start a run up to 15 minutes late. Each look sends the
reminders for slots that start within `reminder_minutes` (30) plus 15 minutes. The slots
are 20 minutes apart, so not all of them start on a quarter hour: a reminder arrives 30 to
45 minutes before a slot on a quarter hour, and 20 to 45 minutes before the others. On the
Hobby plan the schedule cannot run more often than every 15 minutes.
An open staff console also looks once a minute, as a second line. Nobody is reminded who is
already checked in, or whose slot was booked, approved or moved less than 45 minutes before
it starts. The Bookings tab records it in `reminder_status` and `reminder_at`: `sending`
(started), `sent`, `test` (email test mode), `failed` (tried again by itself). A `sending`
that never became `sent` is not sent again, so that nobody gets two; staff see "Reminder may
not have gone out". To make the site send one again, empty that `reminder_status` cell. To
stop all reminders, set `reminder_minutes` to `0`, or pause the schedule in the Vercel
dashboard (project → **Schedules**).

**Photo emails.** Share the Drive folder of photos with the service account as *Editor* and
put its ID in `drive_parent_folder_id`. When staff check someone in (`progress` arrive, or a
later step, or a new session checked in at once), the route
`app/api/staff/customers/[id]/route.ts` runs `makePhotoFolder` (in `lib/service.ts`) with
Next's `after()`, so the reply is not held up and a Drive failure never stops a check-in. It
finds or makes the day folder (`20-01-2027`; another date style already there is used), makes
`[queue number]-[name]` in it (`05-Mali Srisuk`; one with that name already there is used),
shares it as "anyone with the link: viewer", and stores its id in the Customers column
`photo_folder_id`. A failure is logged (`photo folder not made`) and tried again at the
next change to that customer (any PATCH on the route, e.g. Next on Stations). Two calls for
one customer in the same instance share one making. The booth days' folders
(`16-12-2026`, `17-12-2026`) were made ahead, so two first check-ins of a day at once cannot
each make a day folder (`makeDayFolder` in `lib/drive.ts`). The folders belong to the service account, which uses the full `drive`
scope for this. On a customer's card, **Photo email** uses that folder's link
(`photoFolderOf`); without one, `lib/drive.ts` lists the main folder and every day folder in it
(one Drive request each, kept 30 s) and matches names (dashes, underscores and a number in
front are ignored; the folder in the day the customer checked in wins). The email is sent when
staff press Send, and cannot be sent while it still contains the placeholder
`[GG drive link]`.

**Freeing a slot.** In **Customers**, open the person and press **Change slot**, then
**Cancel this booking**, then **Yes, cancel booking**. The slot becomes free for others. A
deposit that was already paid is not refunded by this. If the person is not coming at all,
press **Withdraw** and then **Yes, withdraw** instead: their slot becomes free and their
record stays in the sheet. Never free a slot by deleting a row in the sheet.

**Limits.** One account can upload at most 10 slips and book at most 40 times. After that
the student is told to contact staff, who can still put them in a slot.

## Busy days: Google's limit

Google lets this app read the sheet about 60 times a minute. One student's whole journey
(register, pick a slot, pay) takes only a handful of reads, so a few hundred students
spread over an hour is fine. A hundred students in the same few minutes is not: some of
them will see "The system is busy right now" (or "Something went wrong" when a page cannot
load) and have to try again.

- Do not announce registration to everyone at the same instant. Open it in waves, for
  example one programme at a time.
- One account cannot use the limit up alone: it may change its registration, slot or slip
  10 times a minute, then sees "You are doing that too often" for a minute. Requests that
  would be refused anyway (registration closed, slot closed) are answered without reading
  the sheet.
- Before a big opening, ask Google for a higher limit: Google Cloud Console → IAM & Admin →
  Quotas & System Limits → search for "Google Sheets API" → "Read requests per minute per
  user" → edit, and ask for 300 (the limit for the whole project). Google does not promise
  to approve it and it can take days, so ask at least a week ahead. This is done in the
  Google Cloud project of the service account, by the person who maintains the code.
- When the limit is reached the site waits and tries again by itself for up to about 13
  seconds before it tells someone it is busy, so a short rush only makes pages slower.

## Before the event: checklist

1. Slots tab: the real dates and times of both sessions. Check them on the **Schedule** page.
2. Settings tab: prices, package description, PromptPay name and QR, contact. For the
   outdoor session: `outdoor_price`, `outdoor_deposit`, `outdoor_description`, then
   `outdoor_open` set to `yes` (or left at `no` if you do not offer it). The home page also
   shows the poster, which is a picture and does not follow the sheet: check that the two
   agree, and [change the poster](#change-the-poster) if they do not.
3. Staff tab: every staff member's Google account. Check that the staff username and
   password open `/staff`, and that only the team has them.
4. **Stations** tab of the staff console: the stations the booth will have, in order.
   **Props** tab: the props and poses, with a picture each. Open `/board` on the screen you
   will use at the booth.
5. Sheet sharing is **Restricted**.
6. Expecting a rush? Read [Busy days](#busy-days-googles-limit) first.
7. Set `registration_open` to `yes`, and before you share the link make one test booking
   from start to finish with your own Google account (nobody can register while it is `no`).
   Check that the QR picture and the account name show on the pay page, upload any picture
   as the slip, approve it in the staff console and check that the email arrives. Then
   cancel the booking from the customer's card in the staff console.
8. Share the link.

## After the event

The sheet holds personal details and payment slips, so do not keep them longer than
needed. When the photos have been sent, the accounts are settled and nobody uses the site
any more:

1. If the association needs a record, download a copy of the sheet (**File → Download**)
   and keep it somewhere private.
2. Delete the rows of the **Slips** tab (keep row 1), or delete the whole sheet. If the
   sheet shows its warning, continue this time.
3. Remove everyone from the **Staff** tab.

---

## For the person who maintains the code

The app is in [`apps/web`](apps/web): Next.js (App Router), TypeScript, Tailwind. It talks to
Google Sheets and Drive with a service account, signs people in with Google (Auth.js) and
sends email through Gmail. The design is in
[`docs/superpowers/specs`](docs/superpowers/specs/2026-12-13-photo-booth-system-design.md).

### Run it on your computer

```bash
cd apps/web
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run setup-sheet          # creates the tabs named by SHEETS_TAB_PREFIX
npm run dev                  # http://localhost:3000
```

With `SHEETS_TAB_PREFIX=test_` every tab is named `test_…`, so rehearsals never touch real
data. With `DEV_LOGIN=1`, `npm run dev` lets you sign in by typing any email. That option
does not exist in the deployed site: it needs a development build, and it is switched off
whenever `VERCEL` is set. If the typed-email form is missing on your computer, check that
your `.env.local` has no `VERCEL=` line (`vercel env pull` can add one).

### Environment variables

| Name | What it is |
| --- | --- |
| `SPREADSHEET_ID` | The sheet's ID: the part of its address between `/d/` and `/edit`. |
| `GOOGLE_SERVICE_ACCOUNT_BASE64` | The service account key file, base64-encoded. |
| `SHEETS_TAB_PREFIX` | Prefix for every tab name. `test_` locally, **not set** in production. |
| `AUTH_SECRET` | Any long random text: `openssl rand -base64 32`. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | The Google sign-in client. |
| `STAFF_USER`, `STAFF_PASSWORD` | The shared staff sign-in for `/staff`. The password must be at least 12 characters, or this sign-in stays off. Leave both unset to allow Google accounts only. Changing either one signs out every staff session made with the old pair (redeploy after changing). |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | The Gmail account that sends the emails, with an app password. |
| `EMAIL_DRY_RUN` | `1` prints emails to the log instead of sending. **Not set** in production. |
| `PUBLIC_BASE_URL` | The site's public address, used for links in emails and QR codes. Leave it empty on your own computer. |
| `DEV_LOGIN` | `1` allows typed-email sign-in in `npm run dev` only, and never on Vercel. |

Secrets live in `.env.local` on your computer and in the Vercel project's environment
variables. Never commit them: this repository is public.

**Google sign-in client.** In Google Cloud Console → APIs & Services → Credentials, create
an *OAuth client ID* of type *Web application* with:

- Authorised JavaScript origins: `https://tasa-photobooth.vercel.app` and
  `http://localhost:3000`
- Authorised redirect URIs: `https://tasa-photobooth.vercel.app/api/auth/callback/google`
  and `http://localhost:3000/api/auth/callback/google`

Set the consent screen to *External* and publish it (*In production*), otherwise only the
test users you list can sign in.

**Service account.** Share the sheet with the service account's email as *Editor*, and the
photos folder as *Editor* too (it makes a folder there for each customer at check-in). The Google Sheets API and Google Drive API must be enabled in its
Google Cloud project.

### Commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. |
| `npm run typecheck` | Checks the types. |
| `npm run setup-sheet` | Creates missing tabs, headers and settings, and adds the warnings people see before editing (see below). Never overwrites a value. Safe to run again. |
| `npm run live-check` | Checks the real sheet behaves as the app expects, including six people booking one slot at once. Uses the prefixed tabs only. |
| `npm run drop-test-tabs` | Lists the rehearsal tabs. Add `-- --yes` to delete them. Refuses without a prefix. |

To set up the real tabs: `SHEETS_TAB_PREFIX= SEED_STAFF_EMAILS= SEED_SLOT_DATES= npm run setup-sheet`.
An empty Slots or Staff tab is filled from `SEED_SLOT_DATES` and `SEED_STAFF_EMAILS`. Setting
them to nothing on the command line, as above, keeps a practice address from `.env.local`
out of the real Staff tab.

### Change the slots

`setup-sheet` fills the Slots tab only while it is empty, with the days in `SEED_SLOT_DATES`
and the grid in `apps/web/lib/slotGrid.ts` (`SLOT_MINUTES`, 20, and `SEED_BLOCKS`, 08:30 to
11:50 and 13:00 to 17:20, so the last slots start at 11:30 and 17:00), once for each
session. To write the whole grid again, for other days, hours or another slot length:

1. On **Schedule**, check both sessions for slots that have a name. A booking whose slot row
   is gone is still a booking, but it is no longer on **Schedule**, so move those people
   first, or keep their rows.
2. In the sheet, delete every row under row 1 of the Slots tab.
3. Change `slotGrid.ts` if the hours or the length change (and deploy), then run:

   ```bash
   cd apps/web
   SHEETS_TAB_PREFIX= SEED_STAFF_EMAILS= SEED_SLOT_DATES=2026-12-16,2026-12-17 npm run setup-sheet
   ```

4. Delete the rows you do not want (for example the outdoor rows of a day without an
   outdoor crew), and look at **Schedule** again.

Changing the slot length does not change `shoot_minutes` and `outdoor_shoot_minutes` (the
countdown on **Booth day**) or the texts in `package_description` and `outdoor_description`:
set those in the Settings tab.

The warnings are Google Sheets *protected ranges* set to "show a warning": the whole of
Customers, Bookings, Slips, Choices, Queue and Stations, and row 1 of Settings, Slots and
Staff. They stop nobody,
and the site's own writes are not affected. Their descriptions start with `TASA site:`,
which is how the script knows not to add them twice. A sheet set up with an older version
has none: run the command once more to add them.

### Change the poster

The home page shows the event poster to everyone, signed in or not, between the first
button and the prices. Tapping it opens the full-size picture. The poster is the file
`apps/web/public/poster.jpg`. To put up another one:

1. Save the new poster as a JPEG about 1,600 pixels wide and under 1.5 MB, and put it in
   place of `apps/web/public/poster.jpg`. From a PDF:

   ```bash
   pdftoppm -r 200 -f 1 -l 1 -jpeg -jpegopt quality=85,progressive=y poster.pdf poster
   mv poster-1.jpg apps/web/public/poster.jpg
   ```

2. In `apps/web/components/Poster.tsx`, rewrite `POSTER_TEXT` to say what the new poster
   says. It is read out to people who cannot see the picture.
3. Run `npm test` in `apps/web` (it checks the file's type, weight and width), then
   [deploy](#deploy).

The poster is a picture, so it does not change when a price changes in the Settings tab.
It is also in this public repository: use only a poster the people in it agreed to show.
To take the poster off the page, remove the line `<Poster className="mt-6" />` from
`apps/web/app/page.tsx`.

### Rebuilding the manual's PDF

The manual is written in [docs/manual/README.md](docs/manual/README.md). The PDF beside it is
made from that file, so make it again after every edit. You need Node.js and Google Chrome:

```bash
cd docs/manual/tools
npm install
npm run build        # writes out/manual.html
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --no-pdf-header-footer --print-to-pdf="$PWD/../TASA-photo-booth-manual.pdf" \
  "file://$PWD/out/manual.html"
```

On Windows or Linux, use the path of Chrome on that computer. The pictures are in
`docs/manual/img`; they come from a practice copy of the site (the `test_` tabs) with made-up
people, never from real customers.

### Deploy

The Vercel project's root directory is `apps/web`.

```bash
cd apps/web
npx vercel@latest deploy --prod
```

When the change adds a tab, a column or a setting, use these three steps instead. The new
version is built first and waits; the sheet is changed a few seconds before it goes live:

```bash
cd apps/web
npx vercel@latest deploy --prod --skip-domain        # prints the new version's own address
SHEETS_TAB_PREFIX= SEED_STAFF_EMAILS= SEED_SLOT_DATES= npm run setup-sheet
npx vercel@latest promote <that address>
```

Do not open the new version's own address before `setup-sheet` has run: its pages fail until
the sheet has the new columns. Run `promote` only after `setup-sheet` has printed `Done.`; if it
stops with an error, the live site still runs the old version and nothing is broken. Never chain
the two with a pipe, which hides the error. `setup-sheet` widens a tab that is too narrow for
its new columns (Google refuses to write past the edge of a tab).

**When a change adds a tab or a column, add it to the real sheet before deploying.** The
site stops on every page ("The … tab is missing the column …", or a plain error page for a
missing tab) if its code expects a tab or a column the sheet does not have. `setup-sheet`
adds missing tabs, headers and settings and never overwrites a value; the code that is live
meanwhile ignores tabs and columns it does not know. One exception: `setup-sheet` replaces an
email text that nobody has changed with the newer default text. Run it right before the
new version goes live, at a quiet time, so that the older code does not send an email with a word in
`{braces}` it cannot fill in.

Do not roll back to a version from before 14 December 2026. That code knows one kind of
session only, and would treat a studio booking and an outdoor booking at the same time as
the same slot.

Use a current Vercel CLI (`npx vercel@latest`): older ones do not know the `schedules`
block in `vercel.json`. After deploying, `npx vercel@latest schedules list` should show
`reminders`. The schedule runs a function that has no public address
(`app/api/schedules/reminders`); only Vercel's scheduler can call it. Vercel Schedules is a
beta feature: if it is ever unavailable, reminders still go out while a staff console is
open.

After changing an environment variable in Vercel, deploy again for it to take effect.

### How the sheet is used

- Every write is plain text, so the sheet never turns `0812345678` into a number or runs a
  formula a student typed.
- Columns are found by their header name and rows by their ID, read fresh just before each
  write. The write itself goes to a row number, and Google Sheets cannot "write only if
  nothing moved". A sort, or a row inserted or deleted, between the read and the write puts
  the write on another record. The code alone cannot rule that out: the rules for editing
  the sheet and the warnings are there to stop it happening by accident.
- A booking is a new row in **Bookings**. If two people claim one slot, the row higher in
  the sheet wins and the other is marked `lost`.
- A slot is a session, a day and a time. The session is the `product` column of **Slots**
  and of **Bookings** (`studio` or `outdoor`); an empty cell means `studio`, so rows written
  before the column existed are studio rows. A person has one live booking, whichever
  session it is for.
- Holds run out by time: nothing has to run for that. The only thing that runs on a timer
  is the reminder email (see *Reminder emails*).
- A slip is shrunk in the browser to a small JPEG, then stored as base64 text split across
  cells of one row in **Slips** (a cell holds at most 50,000 characters). The picture of a
  prop or pose is kept the same way in **Choices**, at most 150 KB, and served from
  `/api/choices/<id>/image?v=…` with a long cache: the `v` changes when the picture does.
- A queue number is never stored on the customer. Checking in appends one line to **Queue**
  (`day`, `customer_id`, `at`); the number is the rank of that line among the day's lines.
  Undoing a check-in keeps the line, so the person gets the same number back.
- The stations are rows in **Stations** (`id`, `name`, `kind`, `sort`, `active`). An empty
  tab means the four built-in stations. A customer's place is `station` and `station_at` in
  **Customers**, and is always read together with their status, so a station that was
  removed or reordered never leaves someone nowhere.
- `/board`, `/api/board`, `/pass/<code>`, `/api/pass/<code>/picks` and the picture address
  are public. The first two answer from a response that Vercel's CDN keeps for 10 seconds.
- Google allows about 60 sheet reads per minute per account. The app answers page views
  from a copy that is at most 5 seconds old, and reads fresh only when it decides something.
- A person always sees their own change at once. The server adds each of its own writes to
  that copy, and the copy is shared by the page code and the API code (Next.js loads
  `lib/store.ts` once for each, so it is kept on `globalThis`). When Vercel runs several
  servers, the reply to a write also sets a signed cookie, `tasa_w`, for 15 seconds: a
  server that did not make the write reads the sheet once instead of trusting an older
  copy. Somebody else's change can still take up to 5 seconds to show.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| "The … tab is missing the column …" | Someone changed a header. Restore row 1, or run `npm run setup-sheet`. |
| "The system is busy right now" | Google's read limit was reached. It clears within a minute. If it happens often, see *Busy days: Google's limit*. |
| The QR picture on the pay page is broken | `promptpay_qr_image` is not the address of a picture file. See *PromptPay QR*. |
| Every page shows an error right after a deploy | The new code expects a tab or column the real sheet does not have. Run `setup-sheet` on the real tabs (see *Deploy*). |
| The queue board says "The booth is not open today." on a booth day | The Slots tab has no row with today's date. |
| A slot is missing from the site | Check its row in the Slots tab: the date typed like `2026-12-16`, the time like `08:30`, `open` set to `yes`, and `product` empty, `studio` or `outdoor`. On **Schedule**, look under the right session. Students see outdoor slots only while `outdoor_open` is `yes`. |
| A staff member sees "This area is for TASA staff" | Add the email of the Google account they signed in with to the Staff tab, or have them sign out and use the staff username and password. |
| "Wrong username or password" on `/staff`, and you are sure it is right | Capitals matter in the password, not in the username. If it was changed, old sessions were signed out: ask the maintainer for the current one. |
| "Too many wrong tries" on `/staff` | Wait 10 minutes. A Google account in the Staff tab still works meanwhile. |
| The `/staff` page shows no username and password boxes | `STAFF_USER` or `STAFF_PASSWORD` is not set, or the password is shorter than 12 characters. |
| No reminder emails go out | Is `reminder_minutes` above 0? Is the `reminders` schedule there and active (`npx vercel@latest schedules list`, or **Schedules** in the Vercel dashboard)? What does `reminder_status` in the Bookings tab say? `failed` points at `GMAIL_USER` / `GMAIL_APP_PASSWORD`. |
| Approving works but "Email not sent" | Check `GMAIL_USER` and `GMAIL_APP_PASSWORD`. The booking is still confirmed; tell the student. |
| "No photos folder is set yet" | Fill in `drive_parent_folder_id` and share that folder with the service account. |
| Google sign-in says "access blocked" | The redirect URI in the Google client does not match the site's address, or the consent screen is still in *Testing*. |
