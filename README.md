# TASA Snap Studio — photo booth booking (January 2027)

One website for the whole photo booth: students register, pick a time slot, pay the deposit
and get a QR pass; staff check slips, run the queue on the day and send the photo links.

- Live site: https://tasa-photobooth-jan27.vercel.app
- Staff console: https://tasa-photobooth-jan27.vercel.app/staff
- Database: one Google Sheet. There is no other database.

It replaces the two Google Forms, the queue page and the dashboard used in May 2026.

## How a booking works

1. The student signs in with a Google account and fills in the registration form.
2. They pick a free slot. The slot is held for 15 minutes.
3. They pay the deposit by PromptPay and upload the slip. The slot now waits for staff.
4. Staff open **Slips** in the staff console and approve or reject the slip.
   - Approved: the slot is confirmed and the student gets an email with their pass.
   - Rejected: the student gets an email with the reason. The slot stays theirs for 24 hours
     so they can upload again.
5. On the day the student shows the QR pass. Staff mark them arrived, start the shoot,
   record what they bought and mark them done.
6. Afterwards staff send each customer the link to their photos from the staff console.

Two students can never get the same slot: when two people press the same slot at the same
moment, one gets it and the other is told it was just taken.

## Running the event from the Google Sheet

Everything the team needs to change is in the sheet. No code changes are needed.

| Tab | What it is | Who edits it |
| --- | --- | --- |
| **Settings** | Prices, event name, PromptPay details, email texts, open/closed | The team |
| **Slots** | One row per time slot: `date`, `time`, `open` | The team |
| **Staff** | Google accounts allowed into the staff console | The team |
| **Customers** | One row per person | The site (fix typos here if needed) |
| **Bookings** | One row per slot claim, with its status | The site only |
| **Slips** | Payment slip images stored as text | The site only |

Changes in the sheet show on the site within a few seconds.

### Settings tab

Change the `value` column only. Each row has a description next to it. The ones to check
before opening registration:

| Key | Meaning |
| --- | --- |
| `registration_open` | `yes` or `no`. `no` stops new registrations and bookings. |
| `package_price` | Base package price in baht (299). |
| `package_description` | What the package includes. Students see this text. |
| `deposit_amount` | Deposit paid when booking (100). It counts toward the package price. |
| `price_minimal_frame`, `price_luxury_frame`, `price_extra_print` | Add-on prices. |
| `price_extra_time`, `price_external_print` | Booth-day extras. They are 0 until you set them. |
| `promptpay_account_name` | The account name students should see after scanning the QR. |
| `promptpay_qr_image` | Address of the PromptPay QR picture. Blank hides the QR. |
| `contact` | How students reach TASA (WhatsApp, LINE). Shown on the site. |
| `early_bird_cutoff` | Registrations up to this time get an Early Bird badge. Blank turns it off. |
| `drive_parent_folder_id` | The Google Drive folder that holds one folder of photos per customer. |
| `email_…` | The texts of the three emails. Words in `{braces}` are filled in by the site. |

**PromptPay QR.** Put the picture somewhere it can be opened by a link and paste that link
into `promptpay_qr_image`. A picture added to `apps/web/public/` (for example
`promptpay.jpg`, used as `/promptpay.jpg`) also works, but this repository is public, so the
picture would be public too.

### Slots tab

One row per slot. `date` is written `2027-01-20`, `time` is written `08:30` (24-hour), and
`open` is `yes` or `no`.

- Add a row to add a slot. Delete a row only if nobody has booked it.
- Set `open` to `no` to hide a slot from students. Staff can still put someone in it.

### Staff tab

One row per staff member: the email of their Google account, and a name. Anyone listed here
can see every customer's details and payment slip, so keep the list short and remove people
when they leave the team.

### Rules for editing the sheet

- Keep row 1 (the headers) as it is. Sorting rows, filtering and adding your own columns
  at the end are all fine.
- Do not change `id`, `claim_id`, `slip_id`, `pass_code` or `status` by hand.
- Do not type in the **Slips** tab.
- Keep the sheet's sharing set to **Restricted**. It holds names, phone numbers and payment
  slips. Share it only with the team and with the service account (as Editor).

## The staff console

Sign in at `/staff` with a Google account listed in the Staff tab.

- **Customers** — search by name, email, phone or student ID. Open a person to see their
  slot, slip, order and pass; edit their details; put them in a slot; add a walk-in.
- **Slips** — slips waiting to be checked, earliest slot first. Approve or reject with a reason.
- **Schedule** — every slot of each day and who has it.
- **Booth day** — the day's queue: who is still to come, waiting, shooting and done, with
  one-tap buttons. Scanning a student's QR pass with a phone camera opens that customer.

**Photo emails.** Share the Drive folder of photos with the service account as *Viewer* and
put its ID in `drive_parent_folder_id`. Inside it, make one folder per customer, named with
the customer's name. On a customer's card, **Photo email** finds their folder, drafts the
email with the link, and sends it when staff press Send. An email cannot be sent while it
still contains the placeholder `[GG drive link]`.

**Limits.** One account can upload at most 10 slips and book at most 40 times. After that
the student is told to contact staff, who can still put them in a slot.

## Before the event: checklist

1. Slots tab: the real dates and times.
2. Settings tab: prices, package description, PromptPay name and QR, contact.
3. Staff tab: every staff member's Google account.
4. Sheet sharing is **Restricted**.
5. Make one test booking from start to finish with your own account, then cancel it from
   the staff console.
6. Set `registration_open` to `yes` and share the link.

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
does not exist in the deployed site.

### Environment variables

| Name | What it is |
| --- | --- |
| `SPREADSHEET_ID` | The sheet's ID: the part of its address between `/d/` and `/edit`. |
| `GOOGLE_SERVICE_ACCOUNT_BASE64` | The service account key file, base64-encoded. |
| `SHEETS_TAB_PREFIX` | Prefix for every tab name. `test_` locally, **not set** in production. |
| `AUTH_SECRET` | Any long random text: `openssl rand -base64 32`. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | The Google sign-in client. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | The Gmail account that sends the emails, with an app password. |
| `EMAIL_DRY_RUN` | `1` prints emails to the log instead of sending. **Not set** in production. |
| `PUBLIC_BASE_URL` | The site's address, used for links in emails and QR codes. |
| `DEV_LOGIN` | `1` allows typed-email sign-in in `npm run dev` only. |

Secrets live in `.env.local` on your computer and in the Vercel project's environment
variables. Never commit them: this repository is public.

**Google sign-in client.** In Google Cloud Console → APIs & Services → Credentials, create
an *OAuth client ID* of type *Web application* with:

- Authorised JavaScript origins: `https://tasa-photobooth-jan27.vercel.app` and
  `http://localhost:3000`
- Authorised redirect URIs: `https://tasa-photobooth-jan27.vercel.app/api/auth/callback/google`
  and `http://localhost:3000/api/auth/callback/google`

Set the consent screen to *External* and publish it (*In production*), otherwise only the
test users you list can sign in.

**Service account.** Share the sheet with the service account's email as *Editor*, and the
photos folder as *Viewer*. The Google Sheets API and Google Drive API must be enabled in its
Google Cloud project.

### Commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. |
| `npm run typecheck` | Checks the types. |
| `npm run setup-sheet` | Creates missing tabs, headers and settings. Never overwrites a value. Safe to run again. |
| `npm run live-check` | Checks the real sheet behaves as the app expects, including six people booking one slot at once. Uses the prefixed tabs only. |
| `npm run drop-test-tabs` | Lists the rehearsal tabs. Add `-- --yes` to delete them. Refuses without a prefix. |

To set up the real tabs: `SHEETS_TAB_PREFIX= npm run setup-sheet`.

### Deploy

The Vercel project's root directory is `apps/web`.

```bash
cd apps/web
vercel deploy --prod
```

After changing an environment variable in Vercel, deploy again for it to take effect.

### How the sheet is used

- Every write is plain text, so the sheet never turns `0812345678` into a number or runs a
  formula a student typed.
- Columns are found by their header name and rows by their ID, read fresh before each write.
  That is why sorting the sheet or adding a column does not break anything.
- A booking is a new row in **Bookings**. If two people claim one slot, the row higher in
  the sheet wins and the other is marked `lost`.
- Holds run out by time. Nothing has to run in the background.
- A slip is shrunk in the browser to a small JPEG, then stored as base64 text split across
  cells of one row in **Slips** (a cell holds at most 50,000 characters).
- Google allows about 60 sheet reads per minute per account. The app answers page views
  from a copy that is at most 5 seconds old, and reads fresh only when it decides something.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| "The … tab is missing the column …" | Someone changed a header. Restore row 1, or run `npm run setup-sheet`. |
| "The system is busy right now" | Google's read limit was reached. It clears within a minute. |
| A staff member sees "This area is for TASA staff" | Add the email of the Google account they signed in with to the Staff tab. |
| Approving works but "Email not sent" | Check `GMAIL_USER` and `GMAIL_APP_PASSWORD`. The booking is still confirmed; tell the student. |
| "No photos folder is set yet" | Fill in `drive_parent_folder_id` and share that folder with the service account. |
| Google sign-in says "access blocked" | The redirect URI in the Google client does not match the site's address, or the consent screen is still in *Testing*. |
