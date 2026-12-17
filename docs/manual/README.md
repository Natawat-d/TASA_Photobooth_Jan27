# TASA Snap Studio: team manual

How to run the graduation photo booth website: for staff before the event, for staff on
booth day, and for the organiser. The booth days are 16 and 17 December 2026. A new organiser starts with the
[Hand-over card](#hand-over-card) and [First jobs](#first-jobs-for-a-new-organiser).

## Contents

1. [Start here](#1-start-here)
2. [What a student does](#2-what-a-student-does)
3. [Staff: before the event](#3-staff-before-the-event)
4. [Staff: on booth day](#4-staff-on-booth-day)
5. [After the shoot: sending the photos](#5-after-the-shoot-sending-the-photos)
6. [Organiser: running the sheet](#6-organiser-running-the-sheet)
7. [When something goes wrong](#7-when-something-goes-wrong)

---

## 1. Start here

TASA Snap Studio is one website for the whole photo booth. Students sign in with a Google
account, register, choose a session (in the studio or outdoor), pick a 20-minute time slot
and pay a deposit by PromptPay. Staff check the payment
slips, run the booth on the day, and send each customer the link to their photos. On booth
day every customer gets a queue number, staff see who is at which station, and a public queue
board shows which number is at the camera. All the data is in one Google Sheet, the Database sheet (in this manual: "the sheet"). The organiser
sets dates, prices and texts in the sheet; nobody needs to change any code for that.

| What | Address |
| --- | --- |
| Student site | https://tasa-photobooth.vercel.app |
| Staff console | https://tasa-photobooth.vercel.app/staff |
| Queue board, for a screen at the booth (no sign-in) | https://tasa-photobooth.vercel.app/board |
| Project README (the full reference) | https://github.com/Natawat-d/TASA_Photobooth_Jan27 |
| This manual, online and as a PDF to print (`TASA-photo-booth-manual.pdf`) | https://github.com/Natawat-d/TASA_Photobooth_Jan27/tree/main/docs/manual |

### Hand-over card

This manual names two people by their job. Each word has one meaning everywhere:

- **The organiser** runs the sheet: dates, prices, the staff list, and opening and closing
  registration.
- **The maintainer** can change the code of the site and its settings on Vercel (the service
  that runs the site).

The outgoing team fills in this card by hand on the printed copy, or sends it privately.
**Never write it into this file**: this file is public on GitHub.

| | Name and how to reach them |
| --- | --- |
| Organiser | ______________________________ |
| Maintainer | ______________________________ |
| Where the staff username and password are kept | ______________________________ |
| Who shares the Database sheet with you | ______________________________ |

**The Database sheet** is a Google Sheet named "Database" in the association's Google Drive.
To give a new organiser access, the previous organiser opens it, presses **Share**, types the
new organiser's Google account, chooses **Editor**, and confirms. Staff who only use the staff
console do not need the sheet.

### Words used in this manual

| Word | Meaning |
| --- | --- |
| Session | The kind of shoot a slot is for. There are two: the **Studio session** at the booth and the **Outdoor session** on campus. Each has its own slots, its own price and its own deposit. A person books one of them. |
| Slip | The screenshot of the bank transfer. The student uploads it to show they paid. |
| Deposit | The part of the price paid when booking. It counts toward the price. Each session has its own. Without a paid deposit there is no booking. |
| Reference number | `TS-` and six digits, for example TS-482715. The site gives it when the deposit is approved. The customer tells it to staff at the booth, or shows its QR code. |
| Hold, held | A slot kept for one student for a short time while they pay. |
| PromptPay | Thai bank transfer by QR code. |
| QR pass | The student's booth ticket: a page with the reference number and its QR code. |
| Staff console | The staff part of the site, at `/staff`. |
| Tab | A named page: **Customers**, **Slips**, **Schedule**, **Booth day**, **Stations**, **Props** in the staff console, or the names at the bottom of the sheet. |
| Station | One stop of the booth day, for example the check-in desk or the camera. Customers walk through the stations in order. |
| Queue number | The number a customer gets when staff check them in: 01, 02, 03 … It is how they are called. |
| Queue board | The public page `/board`: which number is at the camera, who is next, and who is at each station. |
| Props and poses | The things to hold (a cap, flowers) and the ways to stand that a customer can choose for the photo. |
| Filter | A button that shows only the people with one status. |
| Walk-in | A customer that staff add by hand, without the student registering. |
| Early Bird | A mark for people who sent their deposit before a date the organiser sets, and whose deposit was approved. Registering alone does not count. |
| Placeholder | Words that stand in for something the site or you must fill in, for example `[GG drive link]`. |
| Service account | The site's own Google account (a robot). Its address ends in `iam.gserviceaccount.com`. |
| Restricted | Google's sharing setting where only the people listed can open a file. |

### About the pictures

- Many buttons show their words in CAPITAL letters (for example **HOLD THIS SLOT**). This
  manual writes them in normal letters, in **bold**.
- The pictures come from a practice copy of the site, with made-up people, slips and
  PromptPay QR. **The amounts in the pictures are examples.** The real amounts come from the
  Settings tab of the sheet, and the site always shows the real ones.
- In the practice copy both sessions are open, and the outdoor session costs 399 ฿ with a
  200 ฿ deposit. These are examples too. Only the picture of the home page was taken with
  the hand-over prices (599 ฿ and 150 ฿), so that it agrees with the poster on it. While the
  outdoor session is closed (see
  [The outdoor session](#the-outdoor-session)), students see no choice of session, and the
  pages show one price and one deposit.
- Emails were switched off in the practice copy, so some pictures say "test mode". On the
  real site the emails are sent.
- Most pictures show a practice booth day on 20 January. The pictures of the **Stations**
  board, the queue board and the pass with a queue number show a practice day on 14 December.
  These are practice dates. The real booth days are 16 and 17 December 2026.

### When changes show

- Your own action shows on your screen at once. You never need to wait or reload after it.
- Someone else's change (a student, another staff member, or an edit in the sheet) takes up
  to about 5 seconds to reach the site. After that:
  - the staff console shows it at its next update, about every 20 seconds, or at once when
    you press **↻**;
  - a student's booking page and their pass update by themselves about every 5 seconds while
    they are on screen, and at once when the phone is switched back on;
  - any other page shows it when you reload the page.

### The journey of a booking

1. The student signs in with Google and registers. Status: **No slot**.
   Registering keeps no slot.
2. The student chooses a session (when both are open) and picks a free slot. The site holds
   it for 15 minutes. Status: **Waiting for deposit**.
3. The student pays the deposit by PromptPay and uploads the slip. Status: **Slip to check**.
4. Staff check the slip on the **Slips** tab.
   - Approve: status **Confirmed**. The student gets a **reference number**, and an email with
     that number and the link to their QR pass.
   - Reject: status **Slip rejected**. The student gets an email with the reason. The slot
     stays theirs for 24 hours so they can upload a new slip.
5. On booth day, 20 to 45 minutes before the slot, the student gets a reminder email with
   the link to their pass.
6. At **Register** the student tells staff the reference number, or shows the QR code. Staff
   press **Arrived**: the student gets a queue number. The stations at hand-over:
   **Register** → **Payment** → **Waiting area** → **Photo area** → **Photo printing**.
   - **Payment:** staff save the order (**Order & payment**, **Save order**) and the student
     pays all of it before the shoot, on their own phone: the amount, the PromptPay QR and the
     place to attach the slip appear on their booking page. Staff approve the slip.
   - **Waiting area:** they wait for their number.
   - **Photo area:** staff press **Start shoot** and **Done** at the camera.
   - **Photo printing:** staff print, send the link to the photos, and add anything else the
     student wants (more prints, a frame). The extra shows on the student's phone to pay the
     same way.
7. After the shoot, staff send the link to the photos by email. The person's row then shows
   **Photos sent**.

**The deposit keeps a time slot.** A person who registered and paid nothing has no slot, no
reference number and no Early Bird. They can still come to the booth: staff check them in
without a slot, take them when there is a free moment, and they pay everything at the booth
([Someone who has not paid the deposit](#someone-who-has-not-paid-the-deposit)).

---

## 2. What a student does

This section speaks to the student, so you can copy any part of it into a message. The
student needs a Google account and a phone or a computer.

### What a student needs to know

- **Price and deposit:** the home page shows the poster, the price of each session, the
  deposit, the add-ons and what each session includes. The poster is there for everyone,
  signed in or not. Tap it to open it full size and zoom in.
- **Dates and times:** the slot page shows every day and every free time. Slots are 20
  minutes apart.
- **One slot each:** a student has one slot at a time, in the studio or outdoor, not both.
- **Place and opening hours of the booth:** the poster on the home page gives the days and
  the place. The opening hours are not on the site. Tell students
  yourself (see [Decide as a team](#decide-as-a-team-before-the-event)).

### Sign in and register

1. Open https://tasa-photobooth.vercel.app. The page shows the **Sign in to register**
   button, until when you can pay the deposit to be Early Bird, the poster, each session with
   its price and the add-on prices. Further down is
   **How it works**.

   <img src="img/s01-home.png" alt="The top of the home page: the Sign in to register button, the Early Bird note that says to pay the deposit by 15 December, the event poster with the line Tap the poster to see it full size, then the Studio session and the Outdoor session with their prices, the add-on prices and the Sign in to register button again" width="300">

2. Press **Sign in to register**.
3. Press **Sign in with Google** and choose your Google account.

   <img src="img/s02-signin.png" alt="The sign-in page with the Sign in with Google button" width="300">

4. Fill in the **Register** form:
   - **Full name**, **Student ID**, and **Program** (**Master's degree**, **Ph.D.** or
     **Other**).
   - **Email for your photos**: your digital photos are sent here. A personal (non-AIT)
     email is best, because it keeps working after you graduate.
   - **WhatsApp number**, with the country code and without the first 0: 081 234 5678
     becomes +66812345678.
   - **Add-ons (optional)**: press **+** once for each frame or extra print you want. The box
     below shows, for each session, the total, the **Deposit to book a slot** and what you pay
     **Then at the booth**. You choose the session on the next page. You can still change your
     add-ons at the booth. A frame that has run out says **Sold out** and its **+** does not
     work; one with 5 or fewer left says how many.

     <img src="img/t40-frames-sold-out.png" alt="The add-ons on a phone: Minimal frame 60 baht each, Luxury frame 80 baht each with Sold out in red and its plus button greyed out, and Extra 6x4 print 40 baht each" width="320">
   - Your booking page shows the same sum. It takes the deposit off only once you have sent
     it (**Deposit paid**, or **Deposit (being checked)** while staff check the slip). If you
     come without a deposit, you pay the whole total at the booth.
   - **Anything we should know? (optional)**, for example a group you are shooting with.
5. Tick the box to agree that TASA keeps your details and your payment slip.
6. Press **Register** (the older picture below says **Register and pick a slot**). Registering
   does not book a slot: your slot is booked when TASA has approved your payment.
7. Your booking page asks **What would you like to do?**: **📷 Book a photo session** takes you
   to the time slots; **🧳 Bag drop-off** opens the bag form
   ([Leave your bags](#leave-your-bags-bag-drop-off)). You can do both, one after the other.

   <img src="img/s26-choose.png" alt="The next-step box: What would you like to do?, with the Book a photo session button, a line about paying to keep a slot, and the Bag drop-off button with 50 baht a bag, any size" width="300">

   <img src="img/s03-register.png" alt="The filled-in Register form with the two kinds of session, one luxury frame and one extra print, the total with each session, and the Register and pick a slot button" width="300">

### Pick a time slot

1. Choose the session: press **Studio session** or **Outdoor session**. Each box shows the
   price, what the session includes and its deposit, and the one you chose says **✓ Chosen**.
   (If TASA offers one session only, these two boxes are not there.)
2. Press a day. Each day shows how many slots are free.
3. Press a time marked **Free**. It turns red and says **Selected**. (**Taken** belongs to
   someone else. **Closed** is not open for booking.) Each session has its own times: a time
   that is taken in the studio can still be free outdoor.
4. Press **Hold this slot** at the bottom of the screen.

   <img src="img/s04-pick-slot.png" alt="The Pick your time slot page: the Studio session and Outdoor session boxes with Studio chosen, day buttons, a grid of times 20 minutes apart, one time selected, and the Hold this slot button at the bottom" width="300">

The slot is now held for you for 15 minutes while you pay, and the pay page opens. If someone
took the slot a moment before you, the page says "Sorry, someone just took that slot. Please
pick another one."

### Pay the deposit and upload the slip

The **Pay the deposit** page shows your slot and the time you have left.

1. Under **Step 1 · Pay by PromptPay**, scan the QR code with your banking app and pay the
   amount shown: the deposit of the session you chose. Before you pay, check that your banking app shows the account name that is
   written under the QR code.

   <img src="img/s05-pay.png" alt="The Pay the deposit page: the held slot with the time left, the deposit amount, the PromptPay QR code and the account name" width="300">

2. In your banking app, take a screenshot of the transfer slip.
3. Back on the site, under **Step 2 · Upload your slip**, press **Choose a picture** and choose
   the screenshot. The site shows the picture and **Ready to upload**.
4. Press **Send my slip**.

   <img src="img/s06-slip-chosen.png" alt="The chosen slip picture with Ready to upload and the Send my slip button" width="300">

**The time limit.** Send the slip before the time on the page reaches 0:00. If the time runs
out, the page says "Your hold on … has run out." and the slot goes back to everyone. If you
already paid, press **Pick a slot again**, choose a slot, and upload the same slip. Once the
slip is sent, the time limit stops: the slot stays yours while TASA checks it.

**Full-price days.** On some days a slot is booked with the full price, not the deposit
(17 December 2026 is one). On those days the page is called **Pay to book**, and the amount
is the session price plus the add-ons you asked for when you registered (frames, extra
prints). At the booth you pay only for anything you add. The day's tab on **Pick a time
slot** says "· full price".

<img src="img/t41-pay-full-price.png" alt="The Pay to book page on a full-price day: the held slot, the full amount of 399 baht, the PromptPay QR code and the line saying the slot is booked with the full price" width="300">

### Wait for the check

After you send the slip, your booking page says **Slip received — being checked**. A TASA
member checks the slip. You get an email when it is confirmed, and the page updates by
itself. You do not need to do anything else.

<img src="img/s07-waiting.png" alt="The booking page after the upload: Slip received — being checked" width="300">

To send a different picture, press **Upload a different slip**. To see your booking later,
open the site and sign in again: the booking page always shows where you are. Emails go to
your email for photos and to the Google account you signed in with. No email? Look in the
spam folder, then contact TASA.

### Get the pass

When TASA approves the slip, you get an email that your slot is confirmed, with your
**reference number** and a link to your pass. Your booking page shows **Your slot** with
**✓ Deposited**, and **Your pass**: the reference number, for example **TS-482715**, and its QR
code.

<img src="img/s08-confirmed.png" alt="The booking page when confirmed: Your slot with Deposited, and Your pass with the reference number, its QR code and the Open my pass button" width="300">

Press **Open my pass** to show the pass on the whole screen. The link in the email opens the
same pass.

<img src="img/s09-pass.png" alt="The booth pass: the student's name, the status Confirmed, the slot, the list of stations under On the day with Start here on the first one, the button See the live queue board, the reference number and a large QR code" width="300">

Under **On the day** the pass lists the stations of the booth, in the order you will walk
through them. **Start here** marks the first one, the check-in desk.

Between 20 and 45 minutes before your slot you get a reminder email with the link to your
pass. On
booth day, come a few minutes early, tell TASA staff your reference number or show them the
QR code, and pay the rest at the booth. If you are more than 10 minutes late, your slot may be
given to someone else.

### Choose your props and pose

Once your slot is confirmed, your pass shows **Your props & pose**: a picture of each prop and
each pose TASA offers. (If TASA offers none, this part is not there.)

1. Tick what you want: as many as you like, up to 12, or none.
2. Press the red button. It counts your ticks, for example **Save 2 choices**. If you want
   nothing, it says **Save: no props, no special pose**.

You can change your choices until your shoot starts. Choosing before you come saves time at
the booth. If you do not choose, TASA staff ask you at the booth.

### On booth day: your number and the stations

1. At the check-in desk, tell TASA staff your reference number or show them the QR code. They
   check you in, and your pass now shows **Your queue number**, for example **10**.

   <img src="img/s11-pass-number.png" alt="The booth pass after check-in: queue number 10, the line You are at: Gown fitting. Next: Props table., the list of stations with You are here, and the button See the live queue board" width="300">

2. The pass says where you are and where you go next, for example "You are at: Gown fitting.
   Next: Props table.", and lists the stations under **Where you are**. It updates by itself
   about every 5 seconds.
3. Press **See the live queue board** to see which number is at the camera and who is next.
   The same board may be on a screen at the booth. When your number says **Ready**, you are
   at the camera station and your turn is close.
4. When the pass says "It is your turn at the camera. Smile!", it is your turn. It also says
   about how many minutes of your shoot are left.
5. After the last station the pass says "All done." Your photos come by email.

Your booking page (**My booking**) says the same while you are at the booth: your queue
number, the station you are at and the next one, and at the camera **Photo · 8 min left**.

<img src="img/s16-at-the-camera.png" alt="The booking page during the shoot: queue number 01, Your turn at the camera, Photo with 10 min left, and the line Smile! This page updates by itself, above the details and the amount to pay at the booth" width="300">

### Book another session

Want another shoot later, for example in the evening or with your family? Each shoot is a
**session**, with its own time slot, deposit, queue number, order and payment.

1. When your session is done and paid, your booking page shows **Your sessions** and the
   button **Book another session**.
2. Press it, choose **Studio (indoor)** or **Outdoor** (each shows its price and deposit), then
   press **Yes, book session 2**. While the outdoor session is closed, there is no choice: it
   is a studio session.
3. Your page now says **Session 2** next to your name, with the price of the session you chose.
   Pick a time and pay its deposit, as the first time, then come at that time. The slot page
   opens on the session you chose (you can still switch there).

<img src="img/s24-choose-session.png" alt="The Book session 2 box: Which session? with Studio (indoor), 299 baht, deposit 150 baht, and Outdoor, 399 baht, deposit 200 baht, chosen; the buttons Yes, book session 2 and Not now" width="300">

<img src="img/s19-book-another-session.png" alt="The booking page after a paid session: the Your sessions box with the button Book another session" width="300">

<img src="img/s17-session-2.png" alt="The booking page for session 2: Hi Dao with a Session 2 mark, Pick your time slot, and Your sessions listing Session 1 Done, Paid 379 baht, and Session 2 No slot" width="300">

Staff can also start your next session at the booth. Your booking page and your open pass then
move to the new session by themselves.

### Leave your bags (bag drop-off)

You can leave bags with TASA while you take photos: **50 ฿ a bag, any size**. **TASA is not
responsible for any damage to or loss of items left at the bag
drop-off.**

1. Sign in and register. Right after registering, press **🧳 Bag drop-off** under **What would
   you like to do?** (you do not need a photo session). Someone who already has a booking
   finds the **Bag drop-off** box on their booking page: press **Leave bags with us**. The home
   page also says "Only leaving bags? Sign in and register, then choose Bag drop-off".
2. Under **How many bags?**, press **+** or **−** to say how many. Check the **Telephone** number (staff call it about
   your bags; it starts as the WhatsApp number you registered with). Tick the box that says
   TASA is not responsible for damage or loss, then press **Next: pay**.
3. Pay the amount by PromptPay (the QR is right there) and upload the slip, as for a deposit.
   Or pay cash at the TASA desk.
4. When staff accept it, your page shows your bag number, like **BG-001**. Bring your bags to
   the desk and show this number: staff put it on your bags and may take a picture of them. To
   get them back, show the number again.

<img src="img/s21-bag-form.png" alt="The Bag drop-off box: How many bags, 50 baht each, any size, with minus and plus buttons around 2, the Telephone box, the ticked note that TASA is not responsible for any damage to or loss of items, 2 bags, 100 baht, and the button Next: pay" width="300">

<img src="img/s22-bag-pay.png" alt="After asking: 2 bags, 100 baht, with Cancel bag drop-off, then Step 1 Pay by PromptPay with 100 baht and the QR code, and Step 2 Upload your slip" width="300">

<img src="img/s23-bag-number.png" alt="The Bag drop-off box once paid: BG-001, 2 bags, 100 baht, paid, Bring your bags to the TASA desk and show this number, and the note that TASA is not responsible for damage or loss" width="300">

Until it is paid you can press **Cancel bag drop-off**. One drop-off at a time: once your bags
are given back, you can leave bags again.

### Pay for your order at the booth

When you check in, your order is ready to pay. Your booking page then shows
**Payment** with what is **Still to pay**, the PromptPay QR and the place to attach your slip,
right there on your phone. Your pass says it too. Each session is paid on its own.

<img src="img/s18-pay-on-phone.png" alt="The booking page with a payment due: Still to pay 379 baht, Step 1 Pay by PromptPay with the QR code, Step 2 Upload your slip with Choose a picture and Send my slip, and the order below: Package 299, Luxury frames 80" width="300">

1. Under **Step 1 · Pay by PromptPay**, pay the amount shown with your banking app, by the QR
   code, and check the account name.
2. Under **Step 2**, press **Choose a picture**, choose the screenshot of the slip, and press
   **Send my slip**.

Your **pass** (your guide at the booth) shows the same: the amount, the QR and the place to attach
the slip, so you can pay from there too. While a slot is only held for you, the pass also shows
the **deposit** to pay with its QR. **← Back to my booking** at the top of the pass goes back to
your booking page and your details.

<img src="img/s21-pass-payment.png" alt="The booth pass with queue number 01, the Payment box Still to pay 299 baht, Step 1 Pay by PromptPay with the QR code, and Step 2 Upload your slip" width="300">

Your booking page then says **Slip received — being checked**. When TASA accepts it, it says
**Paid in full ✓**. If the slip is not accepted, the page says why: attach the right one in the
same place. If you add something later at **Photo printing** (more prints, a frame), the extra
appears the same way. No email is sent about these slips: look at your booking page.

### If the slip is rejected

You get an email with the reason. Your booking page says **We could not accept your slip.**
with the reason, and the slot is **Still held for you** for 24 hours.

<img src="img/s10-rejected.png" alt="The booking page after a rejection: the reason, Still held for you with the time left, and the Upload a new slip button" width="300">

1. Press **Upload a new slip**.
2. Choose the right picture and press **Send my slip**.

Do this before the time on the page runs out, or the slot goes back to everyone.

### Change, give up or edit

- While your slot is held and you have not sent a slip, your booking page has **Change slot**
  and **Give up slot**. Picking another slot gives up the first one, also when the new slot
  is in the other session.
- **Switch between studio and outdoor.** While both sessions are on offer, your booking page
  has **Switch to the outdoor session** (or **…studio session**), also after you sent a slip
  or your slot is confirmed, until you are checked in. It keeps your day and time, what you
  paid, your reference number and Early Bird; press **Yes, switch to …** to confirm. The new
  session's price counts, and the rest is paid at the booth. If the other session is booked
  at that time, or you paid more than the other session costs, the page asks you to contact
  TASA.

  <img src="img/s25-switch-session.png" alt="The switch box: Move your booking to the outdoor session, same day and time, with the buttons Yes, switch to outdoor and Keep studio" width="300">

- After you sent a slip, contact TASA to change your slot (another time).
- After your slot is confirmed you cannot change its time yourself. Contact TASA.
- To change your details, press **Edit** next to **Your details**, then **Save my details**.

### If the site shows a message

- "The system is busy right now. Please try again in a few seconds.": wait a little and try
  again.
- "You are doing that too often. Please wait a minute, then try again.": wait one minute.
- On the slot page, "The outdoor session cannot be booked now. The times below are for the
  studio session.": TASA closed that session, or it has no slots left. Pick a studio time, or
  contact TASA.
- You cannot sign in with Google: contact TASA. Staff can register you by hand.

---

## 3. Staff: before the event

### Sign in to the staff console

There are two ways in, on the same page. Which one to use:

- **Your own Google account**, if the organiser has put it in the Staff tab
  ([Add a staff member](#add-a-staff-member)). Use this when you can: the sheet then records
  that it was you.
- **The staff username and password**: one pair for the whole team, for the booth phone and
  for helpers. The organiser gives it to you privately; it is never written in this manual.
  Do not pass it on.

1. Open https://tasa-photobooth.vercel.app/staff. The page says **Sign in to continue**.

   <img src="img/t00-staff-signin.png" alt="The staff sign-in page: the Username and Password boxes and the Sign in button, then the Sign in with Google button" width="300">

2. Sign in in one of two ways:
   - Type the **Username** and **Password** and press **Sign in**. Capitals matter in the
     password, not in the username.
   - Or press **Sign in with Google**. The next page is the same as the student sign-in page
     (picture in [Sign in and register](#sign-in-and-register)): press **Sign in with
     Google** there and choose your account.
3. The console opens on the **Customers** tab.

   <img src="img/t01-customers.png" alt="The staff console on the Customers tab: the tabs, the search box, the Walk-in button, the filters and the list of customers" width="760">

**Careful:** 8 wrong passwords from one internet connection lock the password sign-in for 10
minutes. Everyone on the same Wi-Fi is one connection, so at the booth one person's mistakes
lock out the whole team. People already signed in are not affected, and a Google account in
the Staff tab still works. If you are not sure of the password, ask; do not guess.

The staff username and password open only the staff console. To book a slot for yourself,
sign out and sign in with Google.

If you see **This area is for TASA staff**, the Google account you used is not in the Staff
tab. The page shows its email: send it to the organiser, or press **Sign out** and use the
staff username and password.

### The tabs

| Tab | What it shows |
| --- | --- |
| **Customers** | Everyone who registered, newest first. Search, filters, cards, **＋ Walk-in**. |
| **Slips** | Slips waiting to be checked: deposit slips, earliest slot first, and [slips for the order](#check-a-slip-for-the-order). The red number on the tab is how many wait. |
| **Schedule** | Every slot of a day and who has it, for one session at a time. |
| **Booth day** | The booth's day as a list: who is shooting now, who is next, who to phone, and a row for each person with their button, their money and their photos. |
| **Stations** | The booth's day as a board: one column for each station and one card for each customer. Also where you [set up the stations](#set-up-the-stations). |
| **Props** | The [props and poses](#add-props-and-poses) customers can choose, each with a picture. |
| **Bags** | The [bag drop-off](#bag-drop-off) desk: slips to check, bags to take in, bags held. The red number on the tab is how many slips wait. |
| **Sales** | [Sales and stock](#sales-and-stock): the day's money, what was sold, stock left, what each day has reserved, the stock log, quick sales; [Download records](#download-records) as CSV files for Excel. |
| **Tests** | [Test accounts](#test-accounts) and the rehearsal day's own sales. |

On a phone the tabs stand in rows of three.

To update a tab now, press **↻** at the right end of the tabs (see
[When changes show](#when-changes-show)).

On **Schedule**, press **Studio** or **Outdoor** first: each session has its own slots. The
numbers beside the words are the slots taken and the slots in all, over all days (in the
picture, 5 of 69 studio slots are taken). Then press a day. Each box is one slot: the time,
its state and the name. The colour key shows **Confirmed**, **Slip to check**, **Held, unpaid** and **Free**.
A slot whose slip was rejected shows as **Held, unpaid**. A slot the organiser closed shows
**Closed** (it is not in the colour key). Press a box with a name to open that person's card.

<img src="img/t05-schedule.png" alt="The Schedule tab: the Studio and Outdoor buttons with Studio chosen, day buttons, the colour key, and one box per slot with the time, the state and the name" width="760">

The **Outdoor** button is there as soon as the Slots tab has outdoor slots, also while the
outdoor session is closed to students: staff can always give an outdoor slot.

### Check payment slips

Do this often: a student gets the pass only after you approve.

1. Open **Slips**. The line under **Slips to check** gives the deposit amount and the account
   name a correct slip shows. When the two sessions have different deposits, it gives both.
2. Look at each slip. Every slip on this tab has a mark that says what it pays for:
   **📷 Studio (indoor)**, **☼ Outdoor**, or **🧳 Bag drop-off**. Above the picture,
   "Deposit slip · should show … ฿" gives the deposit for that booking's session. On a
   [full-price day](#full-price-days) it says "Full-price slip · should show … ฿" with the
   full amount for that booking. Press the picture to open it full size. Check:
   - the **amount** is exactly the amount after "should show";
   - the money went **to** that account name;
   - the **date** is recent;
   - the bank's own **reference number** on the slip is not on another slip you have seen. Two
     slips with the same one are one transfer: approve only one. (This is not the `TS-` number
     the site gives.)

   (The practice slips in the pictures are made-up copies, so they share one reference, and
   all show 150 ฿. In the picture, Ploy's outdoor slip should show 200 ฿ and does not: a real
   slip like that is rejected.)

   <img src="img/t02-slips.png" alt="The Slips to check page: the two deposit amounts and the account name at the top; a slip for a bag drop-off with the Bag drop-off mark, 3 bags, 150 baht; then the deposit slips, two marked Studio (indoor) and one marked Outdoor, each with the slot, the line Deposit slip, should show 150 baht or 200 baht, the picture and the Approve and Reject buttons" width="760">

3. If everything is right, press **✓ Approve**.

   **Careful:** there is no button to take an approval back. If you approve by mistake, see
   [When something goes wrong](#7-when-something-goes-wrong).

4. If something is wrong, press **Reject…**. Under **Why is the slip rejected? The customer
   sees this.**, press a ready reason or type your own, then press **Reject slip**. (**Back**
   closes the box.) For an amount that is too high, follow what the team decided
   ([Decide as a team](#decide-as-a-team-before-the-event)).

   **Careful:** the student gets the email with your reason at once. Reject only when you are
   sure, and write the reason in simple words.

   <img src="img/t03-reject.png" alt="The reject box: the question, four ready reasons, the reason text, and the Reject slip and Back buttons" width="760">

After each decision the slip moves to **Just decided** at the top of the page. Each line says
**Confirmed.** or **Rejected. The slot stays held so they can upload again.**, then what
happened to the email. On the real site the line is:

- green, **Email sent to …**: the student has the email;
- red, with the student's WhatsApp number: the email failed. See
  [When an email was not sent](#when-an-email-was-not-sent).

<img src="img/t04-decided.png" alt="The Just decided list after approving four slips and rejecting one, each with a line about the email" width="760">

In the picture the lines are yellow and say "Email not sent: the site is in email test mode.",
because it is the practice copy. **Dismiss** removes one line and **Dismiss all** removes the
rest (when there are red lines, it says **Dismiss all but failed emails** and keeps them). The
list is cleared when you leave the page. A waiting slip also shows
on the customer's card, with the same buttons.

### Find a customer and read the card

1. Open **Customers**.
2. Type a reference number, or part of a name, email, student ID or phone number, in the
   search box. For a reference number the six digits are enough: `482715` finds TS-482715. Or
   press a filter: **All**, **Slip to check**, **Confirmed**, **Waiting for deposit** (this includes
   **Slip rejected**), **No slot**, **At the booth**, **Done**, **Done, not paid**, **Photos to
   send**, **No-show / cancelled**. The number on a filter is how many people it holds.
3. Press a name to open the card. Press it again to close it.

   <img src="img/t06-customer-card.png" alt="An open customer card: the slot with Deposited, the lines about the confirmation email and the reminder email, the Arrived and No-show buttons, the contact details with the phone and WhatsApp links, the add-ons asked for, a note, the amount expected at the booth, and the five buttons" width="760">

| Status on the card | Meaning |
| --- | --- |
| **No slot** | Registered only: no slot and no deposit. They can still be checked in, and pay everything at the booth. |
| **Waiting for deposit** | Holds a slot, has not sent a slip yet. |
| **Slip to check** | Sent a slip. It waits on the **Slips** tab. |
| **Slip rejected** | The slip was rejected. The slot is held while they upload a new one. |
| **Confirmed** | Deposit approved. The slot is theirs, and they have a reference number. |
| **Arrived**, **Shooting**, **Done** | Booth day: waiting at the booth, in the shoot, finished. |
| **No-show** | Marked as not arrived. |
| **Cancelled** | Withdrawn by staff. |

Next to the name: **★ Early Bird** (their deposit came in time, see
[Early Bird](#early-bird)), **✓ Deposited** (the deposit is approved), the day and
time of the slot, a blue **☼ Outdoor** when the slot is for the outdoor session, and a red
**Email not sent** when an email failed. On the right, **Copy name** copies the name (to paste
it in a chat, a photo folder or a search); it says **Copied ✓** for a moment. Under the name: the
program and student ID, or **Walk-in** for someone staff added, and the reference number once
there is one.

An open card shows, from top to bottom:

- the slot, what happened to the confirmation email and to the
  [reminder email](#the-reminder-email), and the booth buttons (**Arrived**, **No-show**; see
  [booth day](#check-someone-in));
- **Payment slip**: the picture (it can take a moment to appear);
- the Google account, the email for photos, WhatsApp and student ID (**Copy** copies one).
  Under a phone number, **☎** phones it and **WhatsApp** opens a chat with it;
- **Asked for when registering**: the add-ons, and the student's note. **Prints** is always
  there: every print their order starts with, and how many of them are free (2 for an Early
  Bird, otherwise 1). Once an order is saved at the booth, this box shows that order instead,
  as **Their order · changed at the booth**, with a small line of what they asked for when
  registering: hand over the frames it shows;
- **Expected at the booth** (or **Order saved at the booth**): **Prints: … (… free)**, then what
  they should pay at the booth;
- five buttons: **Props & pose** (see
  [Choose props and pose at the booth](#choose-props-and-pose-at-the-booth)), **Order &
  payment**, **Change slot** (or **Give a slot**), **Photo email** (it reads **Photos sent ✓**
  once the photos are marked as sent) and **Edit details**;
- at the bottom: **Registered:** with the date, **Open pass** (opens their pass) and
  **Withdraw**.

To correct someone's details, use **Edit details**, not the sheet.

### Open or close a slot

On **Schedule**, each slot that has not started has a button under it: **Close 9:30 AM**
stops students booking that slot, and **Open 9:30 AM** lets them book it again. Pick the
session (**Studio** or **Outdoor**) and the day first. A closed slot says **Closed** (or, when
someone has it, for example **Confirmed · closed**).

- Closing does not touch a booking already in the slot: that person keeps it.
- Staff can still give a closed slot with **Change slot** or **Give a slot**.
- The button writes `yes` or `no` in that slot's `open` cell in the Slots tab of the sheet, and a
  line in the Log (`slot_closed` or `slot_opened`).

<img src="img/t42-schedule-close.png" alt="The Schedule for the studio session: the 8:30 AM slot greyed out as Closed with an Open 8:30 AM button under it, and the other slots with Close buttons under them" width="760">

### Change or cancel a slot

Use this when a student asks to move (they cannot change a confirmed slot themselves) or no
longer wants the slot. The site sends no email when you move, give or cancel a slot: tell the
student yourself.

**To move:**

1. Open the card and press **Change slot**.
2. Choose the **Session** (**Studio session** or **Outdoor session**; the box opens on the
   session they have), the **Day** and a **Free time**. A time marked "(closed to students)"
   can still be used by staff.
3. Press **Move to this slot**. (**Close** closes the box.)

If their session has no free slot left, the box says so, for example "There are no free
outdoor session slots left." It never switches to the other session by itself. Choose the
other session under **Session** only when that is what the student wants.

<img src="img/t14-change-slot.png" alt="A customer card with the Change slot box open: Session, Day, Free time, the deposit tick box, the Move to this slot and Close buttons, and Cancel this booking" width="760">

A confirmed booking stays confirmed, and a waiting slip stays waiting. For a confirmed
booking the tick box is already ticked, as in the picture: leave it as it is. For anyone
else, tick it only when you have seen that the deposit is paid. The old slot becomes free.
Their booking page and pass show the new time.

**Careful, when you move someone to the other session:** a yellow box says what the move
does, for example "This moves them from the outdoor session (599 ฿) to the studio session
(299 ฿). Their price and their pass change with it." Also, the site does not keep the amount
that was on the slip. After the move it counts the new session's deposit as paid. If the two
deposits are not the same and the person has paid (or their slip is waiting), a yellow box
says so before you press, for example: "They paid the studio deposit, 150 ฿. After this move
the site counts the outdoor deposit, 200 ฿, as paid. Settle the 50 ฿ difference with them
yourself." Collect or give back the difference by hand, and write it in the **Note** box of
**Order & payment**.

**To cancel:**

1. Open the card, press **Change slot**, then **Cancel this booking** at the bottom of the
   box.
2. The box asks "Cancel the booking for …? The slot becomes free for others." Press **Yes,
   cancel booking** (or **Keep it**).

**Careful:** the slot is free for anyone at once. Cancelling gives no money back; refunds are
a [team decision](#decide-as-a-team-before-the-event).

The person is then **No slot**, and their reference number is gone. They can pick a new slot
themselves; a new booking gets a new number.

**If the person is not coming at all**, press **Withdraw** at the bottom of the card, then
**Yes, withdraw**. Their slot becomes free, their status is **Cancelled**, and everything else
is reset: check-in, order and everything paid, in cash or by slip (the slip pictures stay in
the Slips tab). Their
record stays, and the withdrawal goes in the **Log** tab. **Bring back** makes them active again
with nothing on their record: give them a slot again. A withdrawn customer does not count in the
sales or the stock.

### Add a walk-in

Use this for a person who did not register on the site.

1. In **Customers**, press **＋ Walk-in**. (While the form is open, this button says
   **Close**.)
2. Fill in **Full name**: it is the only box you must fill. Add what else you know. Type
   WhatsApp with +66 like students do; search finds a number in either form. **Google account
   email** is optional: if they later sign in with that Google account, they see this
   booking. If **Email for photos** is empty, the Google account email is used.
3. Press **Add customer**. The form closes and their card opens, with **No slot** and
   **Walk-in**.

   <img src="img/t09-walk-in.png" alt="The walk-in form: Full name, Student ID, Program, Google account email, Email for photos, WhatsApp, the add-ons, Notes and the Add customer button" width="760">

Then give them a slot (next section), or on booth day press **Arrived** on their card: a walk-in
without a slot needs no deposit, and pays everything at the booth. If the
site says "Someone is already registered with that email.", search for that email instead.

### Give a slot to someone who paid another way

Use this for someone who cannot book on the site: for example a walk-in, someone who paid the
deposit to TASA in another way, or someone the site told they changed their slot or uploaded a
slip too many times.

1. Find the person in **Customers** and open the card. If they are not there, add them first
   ([Add a walk-in](#add-a-walk-in)).
2. Press **Give a slot**, and choose the **Session**, the **Day** and a **Free time**.
3. If you have seen that the deposit is paid, tick **The deposit is already paid.** Either way
   the slot is theirs at once. Left empty, it is booked with **no deposit**, like a walk-in:
   they pay everything at the booth, there is no Early Bird, and nothing runs out. Their booking
   page says **Booked by TASA · no deposit**.
4. Press **Put in this slot**.

   <img src="img/t10-give-slot.png" alt="The Give a slot box on a walk-in's card: Session, Day, Free time, the ticked box The deposit is already paid — confirm the slot now, and the Put in this slot button" width="760">

**Careful:** tick the box only when the deposit is really paid. A ticked box shows **✓ Deposited**,
and the deposit of that session is taken off the amount to collect at the booth.

<img src="img/s20-staff-slot-no-deposit.png" alt="A student's booking page for a slot staff gave without the deposit: Your slot, Booked by TASA, no deposit, the reference number and QR code, and To pay at the booth 299 baht" width="300">

The person now has a reference number: it is on the card. The site sends no email when you give
a slot, so tell them the number yourself.

### Confirm a held slot whose deposit came another way

Use this when someone already holds a slot (**Waiting for deposit** or **Slip rejected**) and
pays in cash, or shows you the transfer on their phone.

1. Find the person in **Customers** and open the card.
2. Press **The deposit is paid…**.
3. The box asks "Have you seen …'s deposit?" Press **Yes, confirm the slot** (or **Not yet**).

<img src="img/t25-deposit-paid.png" alt="The card of someone who holds a slot and has not paid: the slot marked No deposit, the box that asks whether you have seen the deposit with the buttons Yes, confirm the slot and Not yet, and under it the Arrived and No-show buttons" width="760">

The same slot is now **Confirmed**. The person gets a reference number and the confirmation
email, as when you approve a slip.

### Early Bird

**★ Early Bird** marks the people who get **2 free 6x4 prints** instead of the 1 free print
everyone else gets (the organiser's rule from 16 December 2026). The site gives the mark by
itself when both are true:

- the deposit was sent by the time in `early_bird_cutoff` (at hand-over: the end of 15 December
  2026). What counts is when the student sent the slip, not when you approved it. When staff
  confirm a slot without a slip, it is that moment;
- the deposit is approved.

Someone who only registered does not have it. The site tells students this on the home page, on
the pay page and on their booking page. The free prints go in their order by themselves when they
check in: **All prints** and **Free prints** start at 2 (plus any extra prints they asked for), so
those 2 are not charged. The number is the `early_bird_prints` setting.

### When an email was not sent

Approving or rejecting always saves your decision, even when the email fails. A failed email
shows as a red line under **Just decided** and as a red **Email not sent** mark on the card.
The open card has a red box that says what the student does not know yet, with their
WhatsApp number.

<img src="img/t13-email-failed.png" alt="A customer card with the red Email not sent mark and the red box with the WhatsApp number and the Send the email again button" width="760">

1. Tell the student yourself, for example on WhatsApp: that the slot is confirmed, or that the
   slip was rejected, why, and until when the slot is held.
2. Press **Send the email again**. If it works, the red box goes away. If it says "Tried
   again just now: the email still could not be sent.", tell the maintainer: the email
   account the site sends from must be checked.

**A student says no email arrived, but the card shows no red mark:** the email was sent. Ask
them to look in the spam folder. Check the two addresses on the card; fix a wrong one with
**Edit details**. To give them the pass now, press **Open pass**, copy the page's address and
send it on WhatsApp.

### Set up the stations

A station is one stop of the booth day. The site starts with four: **Check in**, **Props &
pose**, **Photo** and **Check out**. You can rename them, add your own (for example a gown
table or a prints desk), change their order, and remove the ones you do not use.

Do this before the booth opens. A change shows at once on the **Stations** board, on the
queue board and on every customer's pass.

1. Open the **Stations** tab and press **Edit stations**.

   <img src="img/t21-edit-stations.png" alt="The station editor: the stations in order, each with its kind, the up and down arrows, Rename and Remove; below them Add a station with a name box, an after-which-station list and the Add button" width="760">

2. **Add:** under **Add a station**, type the name (up to 30 letters), choose where it goes
   (for example "after Check in"), and press **Add**.
3. **Change the order:** press **▲** or **▼** on a station.
4. **Rename:** press **Rename**, type the new name, and press **Save**.
5. **Remove:** press **Remove**. The station goes to the **Removed** list at the bottom.
   Nothing is deleted: press **Bring back** there to use it again.
6. **Who goes through it:** the list on each station says **Both sessions**, **Studio only** or
   **Outdoor only**. Each customer walks only the stations of their own session.
7. **A camera for the outdoor session:** press **Add a camera for the outdoor session** (under
   **Add a station**). It adds **Outdoor photo** after the main camera. Outdoor customers then
   go to that camera, studio customers to the main one. Rename it like any station; **Remove**
   sends everyone back to the main camera.
8. Press **Done** to close the editor.

The small line under each station's name says what kind it is:

| Kind | What staff do there |
| --- | --- |
| **Check-in desk** | Press **Arrived**. The customer gets a queue number. |
| **Props & pose** | Tick the customer's props and pose. |
| **Camera** | Press **Start shoot**, then **Done**. |
| **Check-out** | Take the payment and send the photo email. |
| **Extra step** | A station you added. Staff only send people on from it. |

The rules the site keeps:

- The check-in desk is always first. It and the camera cannot be removed. You can rename
  both.
- There is one station of each of the first four kinds, plus at most one camera for the
  outdoor session. A station you add is otherwise an extra step.
- The check-in desk is for everyone, and each camera keeps its session.
- There can be at most 12 stations.
- A station cannot be removed while people who checked in today are at it. The site says, for
  example, "2 people are at "Props table" right now. Move them on first."
- **If you offer no props or poses, remove the Props & pose station.** The site does not skip
  it by itself: every customer is sent to it until you remove it.

### Add props and poses

Customers choose from these: on their own pass before they come, or with staff at the props
station. Each one has a name and, if you like, a picture.

1. Open the **Props** tab.

   <img src="img/t22-props.png" alt="The Props tab: the form Add a prop or a pose with the Prop and Pose buttons, the Name box and Choose a picture; below it the lists of props and poses, each with its picture and the buttons Rename, Change picture and Hide" width="760">

2. Under **Add a prop or a pose**, press **Prop** or **Pose**.
3. Type the **Name**, for example "Graduation cap" or "Jump".
4. Press **Choose a picture** and pick a photo from the phone or the computer. The picture is
   optional. Any photo works: the site makes it small before it saves it.
5. Press **Add this prop** (or **Add this pose**).

Each prop and pose in the lists below has three buttons:

- **Rename**.
- **Add picture** or **Change picture**.
- **Hide**: it is no longer offered, but it stays on the customers who already chose it.
  **Show again** brings it back.

Nothing can be deleted here; hide what you no longer offer. There can be at most 60 props and
poses in all. New ones are listed last.

---

## 4. Staff: on booth day

### Before the booth opens

- Sign in to the staff console on the booth phone before the booth opens. People already
  signed in are not affected if the password sign-in gets locked.
- Know who holds the staff password today, and that at least one person can sign in with a
  Google account from the Staff tab.
- Charge the phone, and check that its camera opens links from QR codes.
- Look at the **Stations** tab: the stations are the ones you use today, in the right order
  ([Set up the stations](#set-up-the-stations)), and the **Props** tab shows what you offer.
- Agree who stands at which station. Each of them opens **Stations** on a phone or laptop.
- Open the queue board on the screen customers will watch
  ([The queue board](#the-queue-board-for-customers)).

### Two ways to see the day

**Booth day** and **Stations** show the same people and the same buttons. Use the one that
fits the job:

| | **Booth day** | **Stations** |
| --- | --- | --- |
| Looks like | A list, in the order of the slot times | A board: one column for each station |
| Best for | One phone that runs everything; phoning people who are late; the money of the day | Several staff, each at their own station |
| Only here | **Not here yet: phone them**, "Paid at the booth on this day", **Done, not paid** | Where each person is, **Next** and **Back**, **Edit stations** |

A button pressed in one shows in the other. From **Booth day**, the link **See everyone by
station** opens **Stations**.

**Studio and outdoor together.** Both sessions are on the same list, walk through the same
stations and share one line of queue numbers. A customer of the outdoor session has a blue
**☼ Outdoor** mark on their row, "· outdoor" after their slot time on the Stations board,
and **Outdoor** under their number on the queue board, so each crew sees who is theirs. A
studio customer has no mark. When a studio shoot and an outdoor shoot run at the same time,
**Now shooting** shows both.

### Open the booth-day list

1. Open https://tasa-photobooth.vercel.app/staff and press **Booth day**.
2. The page opens on today (or the next booth day). To see another day, press it at the top.

   <img src="img/t12-booth-day-phone.png" alt="The Booth day page on a phone at 10:57: day buttons, Now shooting with 2 min left, Next with the person who is waiting, the red list Not here yet: phone them with two people, the four counters, the money line, and a walk-in who is done" width="300">

From top to bottom, the page shows:

- **Now shooting**, **Next** and **Not here yet: phone them**: the live picture of the booth
  ([below](#who-is-shooting-and-who-is-next)). These three boxes show only when the day on
  the screen is today.
- Four numbers: **Still to come** (confirmed, not arrived yet), **Waiting here**, **Shooting**
  and **Done**.
- "Paid at the booth on this day: …": the money saved as paid on that day, typed in or by an
  approved slip for the order, and from how many people. Beside it, **Done, not paid** and **Photos to send** open those lists
  ([After the booth closes](#after-the-booth-closes)).
- **At the booth without a slot today**: people at the booth with no slot on this day. They
  stay listed after they are done.
- **Booked slots**: everyone with a slot that day, in time order.

The page updates by itself about every 20 seconds. So the registration desk, the
photographer and the photo team can each keep it open on their own phone or laptop, and all
see the same thing. On a wide screen the boxes stand side by side:

<img src="img/t17-booth-day-wide.png" alt="The Booth day page on a laptop: Now shooting and Next side by side, the red list of people to phone, the four counters and the money line" width="760">

### Who is shooting and who is next

- **Now shooting** shows who is in the shoot, when it started, and a number: **min left**
  until the shoot should end, counted from the moment **Start shoot** was pressed. When the
  time is up, the number turns red and counts **min over**. Press **Done** when the shoot
  really ends. The length of a shoot is in the Settings tab: `shoot_minutes` for a studio
  shoot (10 minutes at hand-over) and `outdoor_shoot_minutes` for an outdoor shoot
  (20 minutes). The countdown does not include extra time someone bought in advance.
- **Extra time is added by itself when a shoot runs over.** For every started 5 minutes over
  (`extra_time_minutes`), the site adds 1 **Extra time** to the order when you press
  **Done**: 1 to 5 minutes over is 1, 6 to 10 is 2, 14 minutes over is 3. It counts whole
  minutes from **Start shoot** to **Done**, so the seconds it takes to press **Done** cost
  nothing. While the shoot runs over, the card says **+3 extra time at Done**. If someone
  already has more extra time in their order, nothing changes; it never lowers what staff
  put in. Pressing **Done** again later adds nothing. To take it off (the camera broke, the
  team's fault), lower **Extra time** in **Order & payment**. Each unit costs
  `price_extra_time`; at 0 ฿ it is added but costs nothing.

<img src="img/t35-extra-time.png" alt="A card in the Photo column on Stations: customer 07, 14 min over, the line +3 extra time at Done, and the Done button" width="300">
- **Next** shows who goes in next. People who are already at the booth come first, in the
  order of their slots. A walk-in, and someone who came after their slot time, stand where
  they arrived. If nobody is waiting, it shows the next confirmed booking with "Not here
  yet", the slot, and how long until it starts.
- **Then:** names the three people after that, and "(here)" marks who is already waiting.
- Someone with the **Late** mark (more than 10 minutes after their slot) goes to the end of
  this line: the person to get ready is the one who is still expected. They stay on the list
  to phone. In the first 10 minutes after their slot, a person is on both: still in line,
  and on the list to phone.
- The three boxes show today's people only. Someone left on **Arrived** or **Shooting** from
  an earlier day is not in them; clear them with **Done** or **Undo** on their row.
- Press **Start shoot** on the **Next** box when that person goes in. To take someone else
  first, press **Start shoot** on their own row lower down.

### Phone someone who is not here

**Not here yet: phone them** lists every confirmed person whose slot has started and who has
not been checked in, with how late they are.

1. Press **☎** with the number to phone them from this phone, or **WhatsApp** to open a chat.
   "No phone number given" means they left that box empty: open their card (press the name)
   and write to their email. If they typed something that is not a phone number, for example
   a LINE ID, it is shown as plain text.
2. When they arrive, press **Arrived**. If they are not coming, press **No-show**.

The same **☎** and **WhatsApp** links are on every row and on the customer's card.

- A 10-digit number that starts with 0 is read as a Thai number (+66).
- A number from another country needs its country code, for example +44….
- When the site cannot tell the country, it shows **☎** only, with the number as typed, and
  no **WhatsApp** link.
- If two numbers were typed, the links use the first one.

### What a row shows

<img src="img/t16-booth-day-rows.png" alt="Booked slots on a phone: three Done rows with Owes, Not paid and Paid, and Photos to send or Photos sent; a late row with a red border; a Shooting row; and an Arrived row with Start shoot and Undo" width="300">

Each row has the time, the name (press it to open the card), the status and the next button.
It also shows:

| On the row | Meaning |
| --- | --- |
| **✓ Deposited** | The deposit is approved. |
| **☼ Outdoor** (blue) | The slot is for the outdoor session. A studio slot has no mark. |
| **Late**, and a red border | Confirmed, not arrived, and the slot started more than 10 minutes ago. |
| "To collect … ฿" | No order is saved yet. This is what they should pay at the booth, from what they asked for when registering. |
| **Paid … ฿** (green) | The order is saved and paid in full. |
| **Owes … ฿** (red) | The order is saved, and less was paid than it comes to. |
| **Not paid · … ฿** (red) | The shoot is done or the order is saved, and nothing is recorded as paid. |
| **Photos to send** or **Photos sent** | After **Done**: whether the photos are marked as sent ([section 5](#5-after-the-shoot-sending-the-photos)). |
| "TS-482715" | Their reference number, once the deposit is approved. |
| "1 luxury frame · 2 extra prints", or "Package only" | What they take on top of the package: from the saved order, or as registered. |
| A number in a dark box, for example **07** | Their [queue number](#queue-numbers), once they are checked in. |
| Small pictures with names, or "No props, no special pose" | The props and pose chosen for them. |
| "Props & pose still to choose" (red) | They are at the props station and nothing is chosen yet ([how to choose](#choose-props-and-pose-at-the-booth)). |
| **☎** with the number, and **WhatsApp** | Phone them, or open a chat. |
| "Reminder sent 10:22 AM" | The [reminder email](#the-reminder-email) went out at that time. |
| **Reminder not sent** (red) | The reminder email failed. The site tries again by itself. |
| **Reminder may not have gone out** (red) | The site began to send the reminder and could not save the result. It does not send it again, so that nobody gets it twice. If it matters, phone the person. |

People whose deposit is not approved yet (for example **Waiting for deposit** or **Slip
rejected**) are on the list too. They are not counted in **Still to come**, not shown under
**Next**, and not on the list to phone. Their **To collect** has no deposit taken off. They can
still be checked in with **Arrived**: see
[Someone who has not paid the deposit](#someone-who-has-not-paid-the-deposit).

### The reminder email

Between 20 and 45 minutes before a confirmed slot, the site emails the student by itself: the
day and time, the session, about how many minutes are left, their reference number, the link to
their pass, and the rule about being late. The email goes to their email for photos and to
their Google account.

- **When.** The site looks every 15 minutes, on the quarter hours, and that look can start
  up to 15 minutes late. At each look it emails everyone whose slot starts within the next
  45 minutes. The slots are 20 minutes apart, so they do not all start on a quarter hour:
  the email arrives 30 to 45 minutes before a slot that starts on a quarter hour (such as
  9:30), and 20 to 45 minutes before the others (such as 9:10 or 9:50). The 45 is
  `reminder_minutes` in the Settings tab (30) plus 15; `0` there switches reminders off.
- **Who gets none.** Someone who is already checked in. A booking that is not confirmed. A
  slot that was booked or approved less than 45 minutes before it starts (they were told a
  moment ago). A slot that staff moved to a time less than 45 minutes away: tell that person
  yourself.
- **What staff see.** The booth-day row says "Reminder sent" with the time, and the card
  says "A reminder email was sent on …". A red **Reminder not sent** means the email failed.
  The site then tries again by itself every few minutes, until 5 minutes before the slot.
  A red **Reminder may not have gone out** means the site began to send it and could not
  save the result; it is not sent again. Both marks go away once the person is checked in.
- **Very early or late slots.** The site's timer runs from 06:00 to 22:00. For a slot
  outside those hours, a reminder goes out only while a staff console is open on some device.
- **The text** is `email_reminder_subject` and `email_reminder_body` in the Settings tab.

### The Stations board

1. Open https://tasa-photobooth.vercel.app/staff and press **Stations**.
2. The board opens on today (or the next booth day). To see another day, press it at the top.

   <img src="img/t20-stations-wide.png" alt="The Stations board on a laptop: a column for Check in, Props and pose, Photo and Check out, and a Finished column; each card has a queue number, a name and the buttons of its station" width="760">

Each column is one station, in the order customers walk through them. The number at the top
right of a column is how many people are in it. The last column, **Finished**, lists the
people who are through every station, the latest first.

On a phone the columns stand side by side: swipe sideways. The buttons under the days (for
example "1 Check in 4") jump to a column; the red number is how many people are in it.

<img src="img/t23-stations-phone.png" alt="The Stations board on a phone: the day buttons, the buttons that jump to a column, and the Check in column with cards that have the Arrived and No-show buttons" width="300">

What is in each column, and the buttons on its cards:

| Column | Who is in it | Buttons on a card |
| --- | --- | --- |
| The check-in desk | Confirmed bookings of that day who are not here yet, of both sessions. After 10 minutes: a red border and **Late**. Each card has **☎** and **WhatsApp**. | **Arrived**, **No-show** |
| Props & pose | People who are choosing. | **Choose props & pose**; after that their choices, **Change props & pose** and **Next: … →** |
| A station you added | People staff sent there. | **Next: … →**, **← Back** |
| The camera | The person who is shooting, with the minutes left, then the people waiting, in the order of the line. | **Start shoot**, then **Done** |
| Check-out | People after their shoot, with their money (**Paid**, **Owes**, **Not paid**) and **Photos to send** or **Photos sent**. | **Payment**, **Photo email**, **Finish ✓**, **← Back** |

- Press a person's name to open a window with everything for that person: the status, **Now
  at:** with their station, the buttons, **Props & pose**, **Order & payment**, **Photo
  email**, and **Open the full card**. **Undo** is in this window, not on the card.
  **Copy name**, next to the status, copies their name.
- The first column lists confirmed bookings only. A walk-in without a slot, or someone whose
  deposit is not approved, is not on the board until they are checked in: find them in
  **Customers** and press **Arrived**
  ([Someone who is not on the list](#someone-who-is-not-on-the-list)).
- Under the name, a card says the slot time, for example "11:10 AM slot". For the outdoor
  session it says "11:10 AM slot · outdoor".
- The board updates by itself about every 20 seconds. Press **↻** to update it now.

### Queue numbers

- When staff press **Arrived**, the person gets the next number of that day: 01, 02, 03 … in
  the order people are checked in. Every booth day starts again at 01.
- The number is in a dark box beside the person's name in the staff console. The customer
  sees it on their own pass, and it is how they show on the queue board.
- The number stays with the person for the day. **Undo** of a check-in keeps it: checked in
  again on the same day, they get the same number back. So a number can be missing on the
  board. That is normal.
- A person whose shoot is started without **Arrived** gets a number at that moment.
- Someone left on **Arrived** from an earlier day still has that day's number. Press **Undo**,
  then **Arrived**: they get a number for today.

### Send people from station to station

Nothing moves by itself. A person changes station only when staff press a button.

- **Arrived** checks the person in: they get a queue number and stay at the check-in desk
  (**Register**) until staff send them on with **Next: … →**.
- **Next: … →** sends them on one station; the button names the station. **← Back** sends
  them back one.
- At the camera the buttons are **Start shoot** and **Done**. **Done** sends the person to the
  station after the camera.
- **Start shoot** also works from an earlier station: open the person's window and press it.
  They go straight to the camera.
- At the last station the button is **Finish ✓**. The person moves to **Finished**. Pressed
  too early? Press their name in **Finished**, then **← Back to …**.
- **Undo** steps back once, as before. After **Done** or **Start shoot** the person is back
  at the camera. After **Arrived** they are back in the first column.
- If two staff press for the same person at almost the same moment, the second one sees
  "Someone else has just moved them. Look at the board again before you press." Nothing was
  changed by the second press. The board updates: look where the person is now.

### Choose props and pose at the booth

1. On the person's card in the props column, press **Choose props & pose**. If they already
   chose on their pass, the card shows their choices; press **Change props & pose** to change
   them.
2. Tick what they want. The pictures help them choose. Nothing ticked means no props and no
   special pose.

   <img src="img/t24-picker.png" alt="The props and pose window on a phone: pictures of the props and of the poses with two of them ticked, and the buttons Save and send to Photo, Save only and Close" width="300">

3. Press **Save & send to … →** to save and send them on to the next station in one press, or
   **Save only**.

The choices then show on the person's card at every station and on their row in **Booth
day**, so the photographer sees them. A red "Props & pose still to choose" on a **Booth day**
row means the person is at the props station and nothing is chosen yet.

To change someone's choices at another station, press their name and then **Props & pose**.

### The queue board for customers

https://tasa-photobooth.vercel.app/board is a public page: it needs no sign-in. Put it on a
big screen or a TV at the booth. Customers can also open it on their own phone with the
button **See the live queue board** on their pass. Staff find the link at the top of
**Stations**.

<img src="img/b01-board-wide.png" alt="The queue board on a wide screen: Now at the camera with a large number and the minutes left, Next for the photo with numbers marked Ready or with their station, Where everyone is with the numbers at each station, and Finished today" width="760">

- **Now at the camera:** the number that is shooting, and about how many minutes are left.
- **Next for the photo:** the people still to shoot, in order. People already at the camera
  station come first and say **Ready**. The others say which station they are at.
- **Where everyone is:** every station, numbered from **1** (the check-in desk, Register), with
  the numbers at it now; people booked but not here yet are under **Booked next**. At the
  camera station the number in front of the camera comes first, marked **At the camera**
  (it is also in **Now at the camera**), then the numbers waiting for it.
- **Booked next:** the slot times of the next confirmed bookings who are not here yet.
- **Finished today:** how many people are through.
- A small blue **Outdoor** under a number means that person is booked for the outdoor
  session.

<img src="img/b02-board-phone.png" alt="The queue board on a phone: the same parts one under the other" width="300">

- The board updates by itself about every 5 seconds. A red **Reconnecting…** at the top means
  it lost the connection for a moment: it keeps the last picture and tries again.
- It shows numbers only: no names, phone numbers or emails. To show the first name under each
  number, the organiser sets `board_names` to `yes` in the Settings tab. To switch the board
  off, the organiser sets `board_open` to `no`; the page then says "The queue board is
  switched off."
- On a day with no slot in the Slots tab it says "The booth is not open today." and names the
  next booth day.

### Check someone in

1. Find their card in one of these ways:
   - **The reference number.** The student tells you the number, for example TS-482715. Type it
     in the search box in **Customers** (the six digits are enough) and press the name.
   - **The QR code.** Scan it with the phone camera and open the link: their card opens in
     **Customers**. (If the phone is not signed in, sign in first; you come back to the card.)
   - **The name.** Press it in **Booth day**. Check that the number on the card is the number
     they have.

   <img src="img/t26-search-ref.png" alt="The Customers tab on a phone: the six digits of a reference number typed in the search box, and the one card it finds, with the status, Early Bird, Deposited, the slot and the reference number" width="300">

2. Check the card: **Confirmed** with **✓ Deposited** means the deposit is paid. A pass that
   is not confirmed has no reference number and says so under the QR code, for example
   "Deposit not paid yet — this slot is not confirmed." or "Slip rejected — this slot is not
   confirmed."
3. Press **Arrived**. The person gets a [queue number](#queue-numbers) and is at the check-in
   desk (**Register**); send them on to **Payment** with **Next: Payment →** on the Stations board. The row now shows **Arrived**, with **Start shoot** and
   **Undo**. **Waiting here** goes up by one, and the person joins the line under **Next**.

   <img src="img/t15-after-arrived.png" alt="Two booth-day rows on a phone: one with the status Arrived and the Start shoot and Undo buttons, and one still Confirmed with the Arrived and No-show buttons" width="300">

4. Press **Start shoot** when the shoot starts: the person moves to **Now shooting** and the
   minutes start to count. Press **Done** when it ends. The same buttons are on the
   booth-day row, in the boxes at the top of the page, and on the card.

### Take the balance

Checking in (**Arrived**) opens the session's order by itself: the package and the add-ons they
asked for when registering, less a deposit that was paid. Their phone and their pass at once show
**Still to pay** with the PromptPay QR, so they can pay at the **Payment** station. To change it:

1. Open the person's card (press their name in **Booth day**) and press **Order & payment**.
   The form starts from the order as it stands.
2. Correct the numbers with **−** and **+**:
   - **All prints**: every printed photo they take home. For more prints, raise this number.
   - **Free prints**: everyone gets 1 free print, and people with the **★ Early Bird** mark
     get 2. The order starts with them by itself at check-in. Leave it as it is.
   - The site charges each print above the free ones as an extra print.
   - **Luxury frames** and **Minimal frames**.
   - **Extra time** (each **+** is one unit of extra shooting time; a shoot that ran over
     already has it, added at **Done**) and **External prints**
     (prints of photos not taken at the booth). Their prices are in the Settings tab. A
     price is 0 ฿ until the organiser sets it.
3. The box below adds it up and takes off the deposit if it was approved (**Deposit paid**, or
   **No deposit paid** when it was not). **To collect now** is the money to take. For an
   outdoor booking the first line is **Outdoor package** with the outdoor price, and the
   deposit taken off is the outdoor deposit.

   <img src="img/t07-order.png" alt="The Order and payment form: the counts, the total less the deposit, To collect now, Paid at the booth with the In full button, Note, and Save order" width="760">

4. Take the money. Type the amount in **Paid at the booth (฿)**, or press **In full**. Add a
   **Note** if something needs explaining. If the amount is not the amount to collect, a
   warning says so.
5. Press **Save order**.

If the order changes on another screen while the form is open (a [quick sale put on their
bill](#sales-and-stock), or extra time added at **Done**), the form says so in yellow and
**Save order** waits. Press **Load the new order**, check the numbers, then save; otherwise
the other change would be lost.

The card now shows **Order saved at the booth** and "Paid at the booth: …", green when paid in
full and red when less.

**Saving the order tells the customer.** Their booking page and their pass now show the saved
order and what is **Still to pay**, and offer to pay it by PromptPay. Nothing else happens: no
email, and no money moves by itself. If they pay by PromptPay, their slip appears on the
**Slips** tab ([Check a slip for the order](#check-a-slip-for-the-order)). So when you add
something, either take the money and type it in **Paid at the booth**, or tell them to pay
by PromptPay on their phone. Do not do both: if a slip for the order is waiting, the form says
so in yellow. On **Booth day** the row shows **Paid … ฿** in green, or **Owes … ฿**
or **Not paid · … ฿** in red, and the amount is counted in "Paid at the booth on this day".

**Paid** and **Owes** compare the money with the amount that was due when the order was
saved. After a change that alters the price (a new slot, a withdrawal, new prices in the
Settings tab), open **Order & payment** and save the order again. A payment counts on the
day it was first saved: correcting the order on a later day does not move it to that day.

### Check a slip for the order

A customer who pays the rest of their order by PromptPay sends a slip from their phone. It
appears in two places: under **Slips for the order** on the **Slips** tab, with the mark of
their session (**📷 Studio (indoor)** or **☼ Outdoor**), and on their card (the card's head
says **Order slip to check**; the booth-day row says **Slip to check**).

<img src="img/t27-order-slips.png" alt="The Slips tab with Slips for the order: a card with the customer's name, reference number, the line Slip for the order, should show 229 baht, the slip picture, and the Approve and Reject buttons" width="760">

1. Check the slip as you check a deposit slip
   ([Check payment slips](#check-payment-slips)), but against the amount after "Slip for the
   order · should show": what they owed when they sent it.
2. Press **✓ Approve**. The amount counts as paid: the card shows "by transfer slip: … ฿",
   **Order & payment** shows **Paid by transfer slip**, and the booth-day row shows **Paid**.
   The customer's page says **Paid in full ✓**.
3. If it is wrong, press **Reject…**, choose or type the reason, and press **Reject slip**. The
   customer sees the reason on their page and can send a new slip. Nothing they owe changes.

(The practice slip in the picture shows 150 ฿, so a real slip like it would be rejected.)

No email is sent for these slips. If the order was changed after the slip was sent, the card
says so in yellow, with what they owe now: approving adds the amount on the slip, and the rest
is still owed.

### Bag drop-off

Customers ask for a bag drop-off from their booking page (see
[Leave your bags](#leave-your-bags-bag-drop-off)): 50 ฿ a bag, any size. The
**Bags** tab of the staff console is the desk. Tell everyone who leaves bags: **TASA is not
responsible for any damage to or loss of items left at the bag drop-off.** They agreed to it
on their phone; the tab shows it at the top as a reminder.

<img src="img/t31-bags-slip.png" alt="The Bags tab: the prices, Holding 0 bags now, the note that TASA is not responsible for damage or loss, a search box, and under Slips to check a card for Arun Wattana with the phone number, 2 bags, 100 baht, the slip picture and the buttons Approve 100 baht, Reject, Took 100 baht cash and Cancel" width="760">

Each drop-off is a card, in four groups, oldest first. **Copy name**, next to the name,
copies it.

1. **Slips to check.** Check the slip as you check a deposit slip, against the amount on the
   card. These slips are also on the **Slips** tab, under **Slips for a bag drop-off** with the
   **🧳 Bag drop-off** mark, and the number beside **Slips** counts them; you can check them
   on either tab. Press **Approve**: the drop-off gets its number (**BG-001**, **BG-002**, …) and the
   customer's page shows it. If it is wrong, press **Reject…**, choose the reason, and press
   **Reject the slip**: they see the reason and can send a new one.
2. **Not paid yet.** They have not sent a slip. If they pay cash at the desk, press **Took …
   cash**: it gets its number at once.
3. **Paid — bags not here yet.** Check the number of bags against the card, write the number
   on a tag and put it on the bags. **If you can, take a picture of the bags** with the tag on:
   press **📷 Take a picture** (on a phone it opens the camera), check the picture on the card
   (**Take it again** or **No picture** if it is wrong), then press **Bags left with us (with the
   picture)**. No time for a picture? Press **Bags left with us** without one. The time is noted.

   <img src="img/t33-bags-picture.png" alt="A paid card, BG-001 for Arun Wattana, 2 bags, 100 baht, with the picture of the bags and their BG-001 tag, the line Saved when you press Bags left with us, the buttons Take it again and No picture, and below Bags left with us (with the picture) and Cancel" width="760">


4. **Bags we hold.** When they come back, check the number on their phone against the tag, then
   press **Given back to …**. The time is noted, and the card moves to the list under **Show
   given back and cancelled**. The card shows the picture of the bags, if one was taken: check
   it against the bags before you give them back. **📷 Add a picture** (or **Change picture**)
   takes one now, for example if there was no time when they were left.

<img src="img/t32-bags-holding.png" alt="The Bags tab under Bags we hold: the card BG-001 for Arun Wattana, 2 bags, Left at a time, the picture of the bags with their tag, and the buttons Given back to Arun, Change picture and Cancel; at the top, Holding 2 bags now" width="760">

- **Find** a drop-off by name, number (BG-004) or phone number in the box at the top.
- **Cancel…** stops a drop-off. The site does not give money back: if it was paid, give it
  back by hand. A cancelled drop-off no longer counts in the sales.
- If a customer brought more bags than they paid for, take the difference in cash (50 ฿ a bag)
  and note it yourself; the card keeps what they asked for.
- In the list under **Show given back and cancelled**, **picture** opens the picture of those
  bags, in case someone asks about them later.
- The money counts on the **Sales** tab on the day it was paid, as **Bag drop-off**. Test
  accounts' drop-offs are left out.
- The sheet keeps them in the **Bags** tab, one row each. The number comes from the row, so
  never sort, insert or delete rows there.

### No-show, late and undo

- If a confirmed person does not come, press **No-show**. This does not free their slot.
- If they come later, press **Undo**, then **Arrived**.
- **Undo** steps back once: it removes the last step (**No-show**, **Done**, **Start shoot**
  or **Arrived**).
- **Reset status…** (on the full card and in the station window) puts the person back to
  **not checked in** in one press: check-in, shoot, station, No-show, **the order and the cash
  typed in** are cleared, so that session is paid again. A slip the customer attached stays,
  with what it paid. Their queue number for the day stays. Press **Yes, reset**, or **Keep**.
  Every reset is written to the **Log** tab with what was there before.

  <img src="img/t29-reset-status.png" alt="A Session 2 card with the box Put Dao Meesuk back to not checked in? Their check-in, shoot, station, order and cash paid are cleared, and the buttons Yes, reset and Keep" width="760">

### Another session for the same person

A customer can come more than once: each shoot is a **session**, with its own time slot,
deposit, queue number, order and payment. It is not a new customer: in **Customers** their
sessions sit together, marked **Session 2**, **Session 3**. Customers can book another session
themselves ([Book another session](#book-another-session)); staff can start one at the booth:

1. The session before must be done and paid: order saved, nothing owed, no slip waiting.
2. Open their card and press **New session…**. It is grey until the session before is paid; a
   line under it says what is missing.
3. Choose **Studio (indoor)** or **Outdoor**, then press **Yes, start session 2**. A
   **Session 2** card appears under the first: the person is checked in at once with a new
   queue number. Its order starts again at the price of the session you chose, and an outdoor
   session goes to the outdoor camera (it is marked **Outdoor** on the card).

<img src="img/t28-new-session.png" alt="A Session 2 card with the box Start session 3 for Dao Meesuk? and the buttons Yes, start session 3 and Not now" width="760">

- Each session's order and payment are its own: a frame added to session 2 changes neither
  session 1 nor session 3.
- The customer's booking page and pass move to the newest session by themselves.
- All sessions count in the day's takings, and each has its own photo email.
- Each new session is written to the **Log** tab.
- Students are told that if they are more than 10 minutes late, their slot may be given to
  someone else. The site only shows the **Late** mark; what staff then do is a
  [team decision](#decide-as-a-team-before-the-event).

### Someone who is not on the list

The booth-day list shows only people with a slot on that day.

1. Search for the person in **Customers** (reference number, name, phone, email or student ID).
2. Found, with a confirmed slot on another day: open the card and press **Arrived**. They then
   show under **At the booth without a slot today**.
3. Found, but **No slot**: they registered and never paid. Press **Arrived**: they have no
   fixed time and pay everything at the booth. See the next section.
4. Not found: add them with **＋ Walk-in**, then press **Arrived**. They pay everything at the
   booth.

### Someone who has not paid the deposit

They can still come. Press **Arrived** as for anyone else. The deposit only keeps a time slot:
without an approved deposit they have no fixed time (take them when there is a free moment), no
reference number and no Early Bird, and nothing is taken off what they pay at the booth. Their
card shows one of these:

| On the card | What to do |
| --- | --- |
| **Slip to check** | Check the slip on the card first. If it is good, press **✓ Approve**: the deposit then comes off what they pay. Then press **Arrived**. |
| **Waiting for deposit** or **Slip rejected** | If they pay you the deposit now, press [**The deposit is paid…**](#confirm-a-held-slot-whose-deposit-came-another-way) to keep their slot. Or press **Arrived** and take the full price at the booth. |
| **No slot** | Press **Arrived**. If they want a fixed time and there is a free slot, first take the deposit and press [**Give a slot**](#give-a-slot-to-someone-who-paid-another-way) with the box ticked. |

How long people without a slot wait, and whether they get a free slot, is a
[team decision](#decide-as-a-team-before-the-event).

### After the booth closes

Under the four numbers on **Booth day**, two links open the follow-up lists in **Customers**.
The same lists are the filters **Done, not paid** and **Photos to send**.

- **Done, not paid:** everyone whose shoot is done and whose order is not saved as paid in
  full. Open each card, press **Order & payment**, and save what they paid
  ([Take the balance](#take-the-balance)). At the end of the day this list should be empty.
- **Photos to send:** everyone whose shoot is done and whose photos are not marked as sent
  ([section 5](#5-after-the-shoot-sending-the-photos)).

Both lists count all booth days together, not only the day on the screen.

### Sales and stock

The **Sales** tab of the staff console is the point of sale.

<img src="img/t30-sales.png" alt="The Sales tab: day buttons with each day's total, Money in and Sold boxes, the Stock table with received, used and left for minimal frames, luxury frames and 6x4 photo paper, and the Quick sale form with PromptPay chosen and its QR code" width="760">

- **Day buttons:** each booth day, and **All days**, with its total.
- **Money in:** deposits accepted for that day's slots (a deposit counts on the booth day the
  customer reserved, whenever it was paid), sessions paid at the booth (cash typed in) and by slip,
  quick sales in cash and by PromptPay, and [bag drop-offs](#bag-drop-off) paid that day (with
  how many bags), with the total.
- **Sold:** sessions (checked in), frames, extra prints, free prints and external prints. An
  order saved before the customer comes (a pre-order) counts on the day they check in.
- **Stock:** for minimal frames, luxury frames and 6x4 photo paper: what you entered as
  received, what was used, and what is **left** (red, with "low", at 5 frames or 20 sheets).
  Every frame and print on the order of someone who has checked in, and every quick sale, takes
  stock off; each print uses one sheet, the free ones too. To add stock, choose the item, type how many (a minus number,
  like -2, takes some off after a count), add a note, and press **Add to stock**.
- **Reserved for each day:** everyone still to come, who has not checked in yet: a row for each
  booth day from today on (the people booked that day, confirmed or with their deposit slip
  waiting), and **No slot yet** for people registered without a slot, who can still come. Each
  row shows how many sessions, prints (with how many are free) and minimal and luxury frames.
  Each person counts with the order saved for them, or else what they asked for when
  registering plus their free prints. Prints mean sheets of paper, so free and external prints
  count too. **Stock left after all of them** takes the lot off what is left now (red below 0:
  bring more). Once someone checks in, their order moves to **Used** in the Stock table.
- **Frames close by themselves when they run out.** When a frame's **Stock left after all of
  them** is 0, customers can no longer ask for it on the site: their form says **Sold out**
  ([Sign in and register](#sign-in-and-register)). They keep what they already asked for and can lower it. When you
  add stock, or someone lowers theirs or withdraws, it opens again. Staff are not held back:
  the order form, a walk-in and Quick sale still take any number. A frame with no line ever
  typed in under **Stock** is not limited, so enter what you received.

  <img src="img/t39-reserved.png" alt="The Reserved for each day card: a row for Wed 20 Jan with 3 sessions, 3 prints, 2 of them free, 0 minimal frames and 1 luxury frame, and the line Stock left after all of them with the numbers below 0 in red" width="640">
- **Stock log:** every line typed in under **Stock**, newest first: when, which item, the note,
  who typed it, and how many (green for added, red for taken off). The first 15 show; **Show
  all** shows the rest. Frames and prints used by orders and quick sales are not listed here;
  they are counted in the Stock table. A line typed by mistake cannot be removed: type the
  opposite number with a note that says why (for example +1, "Cancels the -1 at 12:44").

  <img src="img/t37-stock-log.png" alt="The Stock log card: three lines of 6x4 photo paper, newest first, each with the time, the note, who typed it, and +2 in green or -1 in red" width="640">
- **Quick sale:** for frames or prints sold on their own. Press **+** for each item, then choose
  how it is paid:
  - **Cash** or **PromptPay** (the QR shows on the screen for the customer to scan), and press
    **Record sale**. A sale made by mistake: **Void…**, then **Yes, void it**. It stops counting
    and its stock comes back.
  - **On their bill**, for someone checked in today who will pay later with the rest of their
    order. Choose them under **Whose bill?** (by queue number and name) and press **Put on
    bill**. The items join the order of the session they checked in for, and what they owe goes
    up by the sale's price. Their phone shows the new **Still to pay** with the PromptPay QR, and
    they pay it all together, in cash at the **Payment** station or by slip. The order's note
    says "Quick sale: …" and the **Log** tab has a `bill_sale` line. It is not in the quick
    sales list: the money counts when the order is paid, and the stock through the order. To
    take it off again, open their **Order & payment** and lower the numbers. Someone who has
    not checked in cannot be chosen: take the money now instead.

  <img src="img/t36-bill-sale.png" alt="The Quick sale form with a luxury frame and a 6x4 print (120 baht), On their bill chosen, Whose bill showing #01 Mali Srisuk, Studio, the line saying 120 baht goes on their order so they will owe 539 baht, and the Put on bill button" width="560">

The sheet keeps them in the **Sales** and **Stock** tabs. A rehearsal day named in the
`test_days` setting (15 December 2026 at hand-over) has no day button and is left out of
**All days** and of the stock.

### Download records

At the bottom of the **Sales** tab, **Download records** saves each kind of record as a CSV
file that opens in Excel or Google Sheets. Each file is read from the sheet at that moment and
named with the day, for example `tasa-orders-2026-12-17.csv`. Download them all at the end of
each booth day to keep a copy.

<img src="img/t38-downloads.png" alt="The Download records card with six buttons: Orders, Bookings and deposits, Quick sales, Stock log, Bag drop-offs and Change log" width="640">

| File | One line for each | What is in it |
|---|---|---|
| **Orders** | session (a person with two sessions has two lines) | day and queue number, name, student ID, emails, WhatsApp, studio or outdoor, status, Early Bird, deposit, reference number, slot; prints (all and free), frames, extra time, external prints; the order's price (`due`), paid at the booth, paid by slip, still `owed`, the order note; when they registered, arrived, started, were done, got their photos; `test` says `yes` for a test account |
| **Bookings & deposits** | booking, the cancelled ones too | reference number, name, session, slot, status, when the deposit slip came and who decided it |
| **Quick sales** | quick sale | items, total, cash or PromptPay, note, and who voided it if it was voided |
| **Stock log** | line in the **Stock** tab | when, who, item, how many (minus for taken off), note |
| **Bag drop-offs** | bag drop-off | reference number, name, bags, total, status, payment, when the bags were dropped off and returned |
| **Change log** | line in the **Log** tab | each staff change the site records (resets, withdrawals, new sessions, sales on a bill, test accounts…) with what it was before |

The buttons work for signed-in staff only. A record removed from the sheet (its ID blanked) is
left out. A name or note that starts with `=`, `+`, `-` or `@` gets a `'` in front, so Excel
shows it as text and does not run it as a formula.

### Test accounts

To try the live site without spoiling the figures, make the account a test account. Open the
**Tests** tab, search for the name, and press **Make test account** (or, on a customer's card,
**Make test account** at the bottom). A test account goes through every screen with a **TEST**
mark, but the sales, the stock and the day's takings leave it out. The mark covers all of a
person's sessions; **Not a test account** takes it off. Each change goes in the **Log** tab. A real
customer should never be a test account.

A test account books only on the test days named in the `test_days` setting (15 December 2026 at
hand-over): its slot picker shows only those days, their staff-only slots too. Real customers
never see or book a test day.

At the top of the **Tests** tab, **Sales on the test day** shows what the rehearsal sold, in the
same boxes as the **Sales** tab (Money in, Sold), counting everything done on the test day, test
accounts included. None of it counts on the **Sales** tab.

<img src="img/t31-tests.png" alt="The Tests tab: the list of test accounts with Not a test account, and the search to make someone a test account" width="760">

---

## 5. After the shoot: sending the photos

### How it works

Each customer gets one email with the link to their own Google Drive folder of photos.

- **The main photos folder.** One folder in Google Drive holds all the photos. The organiser
  makes it once and connects it to the site ([Photos folder](#photos-folder)).
- **The site makes each customer's folder when they check in.** A few seconds after
  **Arrived**, a folder named **[queue number]-[name]**, for example `05-Mali Srisuk`, appears
  in that day's folder (`16-12-2026`; the site makes the day folder too). It is shared so that
  anyone with the link can see it. Each session has its own folder, with that day's queue
  number.
- **Put the photos in it.** On the customer's card (under **Photos (Google Drive)**) and in
  their window on **Stations**, **📁 Photos folder** opens it (the link shows within about
  20 seconds of **Arrived**, when the screen reloads). Upload that customer's photos there.
- **The link.** The photo email already has the link to this folder in place of
  `[GG drive link]`.
- **No folder after check-in?** The site could not make it: usually the main photos folder is
  not shared with the site as **Editor** ([Photos folder](#photos-folder)). The site tries
  again the next time staff press anything on their card (**Next**, **Start shoot**,
  **Done**). Meanwhile make the folder by hand, as below.

<img src="img/t34-folder-link.png" alt="The window of customer 01 Bee Thanakorn on the Stations tab: Done, the 9:10 AM slot, Copy name, the phone number, WhatsApp, and the link Photos folder, then the buttons" width="700">

**A folder made by hand** (for someone checked in before the site made folders, or when it
could not): make it in that day's folder and name it the same way, `05-Mali Srisuk`. The site
also finds a folder named only with the customer's full name, with or without the number,
dashes or underscores (`Mali Srisuk`, `05-Mali_Srisuk`). Do not use a nickname or only the
first name: the site matches the name, not the number. If someone came on both days, the
folder in the day folder of the day they checked in wins.

### Share a customer's folder

Folders the site makes are shared already. A folder made by hand must be shared. In Google
Drive:

1. Right-click the customer's folder → **Share** → **Share**.
2. Under **General access**, change **Restricted** to **Anyone with the link**. Keep the role
   **Viewer**.
3. Press **Done**.

Share each customer's folder on its own. Do not change the sharing of the main photos folder.
To test the link, open it in a private (incognito) browser window: if you see the photos
there, the customer can too.

### Send the email

The email text is in the Settings tab of the sheet. Where the link goes, it has the
placeholder `[GG drive link]`. The site puts the link of the customer's folder (the one made
at check-in, or else one named like the customer) in place of `[GG drive link]`.

1. Find the customer in **Customers** and open the card. The **Photos to send** filter lists
   everyone whose shoot is done and whose photos are not marked as sent.
2. Press **Photo email**. The site fills in **To**, **Subject** and **Message**, and looks for
   the customer's folder. The first line of the form says what it found:
   - "✓ Drive folder found: “…”. Check it is the right person before sending." The link is in
     the message.
   - A red line: no folder. See [No folder found](#no-folder-found).

   <img src="img/t08-photo-email.png" alt="An open card: under Photos (Google Drive) the link Photos folder; below, the photo email form with the green line Drive folder found: 06-Arun Wattana, To, Subject TASA-Snap-Studio - Arun Wattana, and the Message with the Google Drive folder link where the placeholder was, then Send email and Close" width="760">

3. Check before you send:
   - The folder named in the first line is this customer. Open the link in the **Message**
     and look at the photos: they must be in it.

     **Careful:** without a folder made at check-in, the site picks the folder whose name is
     closest to the customer's name. If the customer's own folder is missing or named
     differently, a folder that shares one word (for example the same first name) can be
     picked. Never send without opening the folder.

   - **To** has the customer's email for photos and their Google account, separated by a
     comma.
   - **Subject** comes from the Settings tab, for example "TASA-Snap-Studio - Mali Srisuk".
     Read it and the **Message**.
4. Press **Send email**. The form says "Sent to …" and the button says **Done ✓**. On the card
   the button becomes **Photos sent ✓**, and the person's row on **Booth day** shows **Photos
   sent**.

**A second email.** If the photos are already marked as sent, the form says "The photos were
marked as sent on … by …". Send another email only for a reason, for example a wrong link the
first time.

### Photos sent another way

If the customer got their photos without this email (for example a link sent on WhatsApp),
mark it by hand so that the lists stay right:

1. Open the card and press **Photo email**.
2. At the bottom of the form, beside "Sent the photos another way?", press **Mark as sent**.
   No email goes out. The form now says "The photos were marked as sent on … by …".

The line "Sent the photos another way?" shows only for a person whose shoot is **Done**.

Marked by mistake? Press **Mark as not sent** in that line. The form asks once more, because
this removes the note of who sent the photos and when: press **Yes, mark as not sent**, or
**Keep it**. The person is then back on the **Photos to send** list.

### No folder found

**While `[GG drive link]` is in the message**, a red warning says "The placeholder [GG drive
link] is still in the message. Replace it with the Drive link before sending." and **Send
email** cannot be pressed. The red line at the top says why there is no link:

- "No Drive folder is named like this customer yet. Paste the link yourself, or create the
  folder and look again." The site did not make one at check-in. Make the customer's folder by
  hand as in [How it works](#how-it-works), share it, then press **Look again**. Or paste the link
  yourself (below).
- "No photos folder is set yet (drive_parent_folder_id in the Settings tab)." or "The photos
  folder could not be read. …": the organiser must connect the main photos folder
  ([Photos folder](#photos-folder)). Meanwhile, paste the link yourself.

**To paste the link yourself:** in Google Drive, right-click the customer's folder →
**Share** → **Copy link**. In the **Message**, select the words `[GG drive link]` and paste.

### The wrong folder was found

1. In the **Message**, select the whole wrong link and delete it.
2. In Google Drive, right-click the right folder → **Share** → **Copy link**, and paste it
   where the wrong link was.
3. Open the new link to check it, then send.
4. Rename the customer's folder to their name as on the card, so the site finds it next time.

---

## 6. Organiser: running the sheet

### Open the sheet

Open the Database sheet from your Google Drive (see the [Hand-over card](#hand-over-card) if
you cannot). The tab names are at the bottom of the screen; press one to open it.

| Tab | What it holds | Who edits it |
| --- | --- | --- |
| **Settings** | Prices, PromptPay details, email texts, open or closed. Columns: `key`, `value`, `description`. | You |
| **Slots** | One row per time slot. Columns: `date`, `time`, `open`, `product`. | You |
| **Staff** | The Google accounts allowed into the staff console. Columns: `email`, `name`. | You |
| **Customers** | One row per person, and one more for each extra session they come for (`round` is the session number, `round_of` the first row; `test` is `yes` for a test account; `product` is `studio` or `outdoor`, the session chosen when a later session was started; `photo_folder_id` is the Drive folder made for the session's photos at check-in). | Only the site |
| **Bookings** | One row per slot booking, with its status. | Only the site |
| **Slips** | The payment slip pictures, stored as text. | Only the site |
| **Choices** | The props and poses, with their pictures stored as text. | Only the site (use the **Props** tab of the staff console) |
| **Queue** | One line per person per booth day: the order of the queue numbers. | Only the site |
| **Stations** | The stations of the booth day and their order. | Only the site (use **Edit stations**) |
| **Log** | One line per reset, new session and test-account change: when, who, and what was there before. | Only the site |
| **Sales** | One row per quick sale (frames or prints sold on their own), voided ones too. | Only the site (use the **Sales** tab) |
| **Stock** | One row per stock received or corrected. | Only the site (use the **Sales** tab) |
| **Bags** | One row per bag drop-off: name, phone, how many bags, the money, its number (`ref_no`), when the bags were left and given back, and the picture of the bags (`photo_id`, kept in the Slips tab). | Only the site (use the **Bags** tab) |

After an edit, check the result on the site ([When changes show](#when-changes-show)).

### The Settings tab

Each row is one setting: its name is in column `key`, what it is in `description`. Change
only the `value` column.

| Setting (`key`) | What to put in `value` |
| --- | --- |
| `registration_open` | `yes` to open, `no` to close ([details](#open-and-close-registration)). |
| `package_price`, `package_description` | The price of the studio session and what it includes. |
| `deposit_amount` | The deposit paid when booking a studio slot. |
| `outdoor_open` | `yes`: students can book the outdoor session. `no`: they see the studio session only ([The outdoor session](#the-outdoor-session)). |
| `outdoor_price`, `outdoor_deposit`, `outdoor_description` | The price of the outdoor session, its deposit, and what it includes. |
| `outdoor_included_prints` | How many free printed photos the outdoor session includes (1 since 16 December 2026). An order for an outdoor customer starts with this many free prints (an Early Bird gets `early_bird_prints` instead). |
| `price_minimal_frame`, `price_luxury_frame`, `price_extra_print` | Add-on prices. |
| `price_extra_time`, `price_external_print` | Booth-day extras. A price is 0 until you set it. |
| `promptpay_account_name`, `promptpay_qr_image` | The account name students should see, and where the QR picture is ([PromptPay QR](#promptpay-qr)). |
| `contact` | How students reach TASA (WhatsApp, LINE). Shown on the site. |
| `drive_parent_folder_id` | The main photos folder, shared with the site as Editor ([Photos folder](#photos-folder)). Blank: no folders are made at check-in. |
| `early_bird_cutoff` | Optional: deposits sent up to this time get **★ Early Bird** once they are approved ([Early Bird](#early-bird)). Empty: no Early Bird. |
| `test_days` | Rehearsal days, like `2026-12-15` (several: a comma between). Everything done on them is left out of the **Sales** tab: orders checked in, quick sales, deposits for their slots, money taken. At hand-over: `2026-12-15`. |
| `full_price_days` | Days on which booking a slot costs the full price instead of the deposit, like `2026-12-17` (several: a comma between). Blank: none ([Full-price days](#full-price-days)). |
| `early_bird_offer` | What Early Bird people get, in a few words: `2 free printed photos`. Students see it in the sentence "pay your deposit by … and get …". Empty: the site does not mention the offer. |
| `early_bird_prints` | How many free 6x4 prints an Early Bird gets (2). Their order starts with these at check-in, in place of `included_prints`. |
| `reminder_minutes` | How many minutes before a slot the [reminder email](#the-reminder-email) goes out (30). `0` sends none. |
| `shoot_minutes`, `outdoor_shoot_minutes` | How many minutes one studio shoot (10) and one outdoor shoot (20) last. **Booth day** counts down from it. |
| `extra_time_minutes` | A shoot that runs over gets 1 **Extra time** for every started block of this many minutes over (5), added at **Done**. 0: never added by itself. |
| `board_open` | `yes` shows the public [queue board](#the-queue-board-for-customers); `no` switches it off. |
| `board_names` | `no`: the queue board shows numbers only. `yes`: it also shows each person's first name. |
| `bag_open` | `yes`: customers can ask for a [bag drop-off](#bag-drop-off) on their booking page. `no`: they cannot ask for a new one (those already asked for go on). |
| `bag_price` | The price of one bag, any size (50). |
| `bag_disclaimer` | The note customers tick before they leave bags, shown on their page and on the **Bags** tab: "TASA is not responsible for any damage to or loss of items left at the bag drop-off." |

You may also change `hold_minutes` (15), `reject_hold_hours` (24; also the hold when staff
give an unpaid slot), `late_minutes` (10), `included_prints` (1: the free print everyone gets),
`early_bird_prints` (2: free prints for an Early Bird, in place of the 1) and the
`email_…` texts. In
the email texts, keep the words in `{braces}` and `[GG drive link]`: the site fills them in.
`{product}` becomes "Studio session" or "Outdoor session", and `{ref}` the reference number: keep
`{ref}` in the confirmation and the reminder. There are four emails: confirmation
(`email_confirm_…`), rejection (`email_reject_…`), reminder (`email_reminder_…`) and photos
(`email_photo_…`).

- **Numbers:** type digits only, for example `150`, not `150 baht` or `1,500`. If the site
  cannot read a number, it quietly uses its own built-in number instead. So after every
  change, open the home page and check the prices.
- **`early_bird_cutoff`:** copy this example and change only the date and time:
  `2027-01-10T23:59:59+07:00`. The `+07:00` at the end means Bangkok time; keep it.

### PromptPay QR

`promptpay_qr_image` tells the site where the QR picture is:

- A value that starts with `/`, such as `/promptpay.jpg`, is a picture that is part of the
  site itself. Only the maintainer can replace it.
- Or use a picture on Google Drive, without the maintainer:
  1. Save the TASA account's PromptPay QR as a picture (bank apps can show and save the QR
     for receiving money). Upload it to Google Drive.
  2. Right-click it → **Share** → **Share**. Under **General access** choose **Anyone with
     the link**, then **Done**.
  3. Right-click it → **Share** → **Copy link**. The link looks like
     `https://drive.google.com/file/d/FILE_ID/view?…`. `FILE_ID` is the part between `/d/`
     and `/view`.
  4. In `value`, type `https://lh3.googleusercontent.com/d/` followed by that `FILE_ID`.
     A normal Drive link does not work here.

**Careful:** a wrong QR sends deposits to the wrong account. After any change, open the pay
page (in a test booking), scan the QR with your banking app, and check the account name the
app shows. You can stop there, before paying.

### Photos folder

The site reads the main photos folder with its service account. Set it up once:

1. Open the sheet and press **Share**. In the list of people, find the address that ends in
   `iam.gserviceaccount.com`, and copy it. Close the box without changing anything.
2. In Google Drive, make a new folder for the photos.
3. Right-click it → **Share** → **Share**. Paste the address, choose **Editor** (the site
   makes a folder in it for each customer at check-in), and confirm.
4. Open the folder. Its address in the browser ends with `/folders/` and a long code. Copy
   the code.
5. In the Settings tab, paste the code in the `value` of `drive_parent_folder_id`.

The site then makes the day folders and the customers' folders inside it
([How it works](#how-it-works)). Those folders belong to the site's account: to delete them
after the event, an organiser removes them from the main folder.

### Add a staff member

1. Open the sheet and press the **Staff** tab at the bottom.
2. In the first empty row, type the Google account they sign in with under `email` (for
   example an address that ends in `@gmail.com`), and their name under `name`.
3. About 5 seconds later, they open (or reload) https://tasa-photobooth.vercel.app/staff and
   sign in with Google.

Anyone on this list can see every customer's details and slips, so keep it short and delete
the row when someone leaves the team. Put at least the organisers' Google accounts here: then
there is always a second way in if the password sign-in is locked.

### The staff username and password

The pair is not in the sheet. The outgoing team hands it over privately, and the
[Hand-over card](#hand-over-card) says where it is kept. Give it to each staff member in a
private message. Never put it in the sheet, a group chat or a shared document.

**Change the password** when someone leaves the team, after the event, and whenever it may
have leaked. This is a job for the maintainer, on vercel.com:

1. Open the project of the site → **Settings** → **Environment Variables**.
2. Find `STAFF_PASSWORD` and press **Edit**.
3. Type a new value made by a computer: long and random, at least 12 characters, with no
   words, names or years. (A password manager can make one. With fewer than 12 characters
   the password sign-in switches off.)
4. Press **Save**.
5. Open **Deployments**, then the latest one, and press **Redeploy**. The new password works
   when this finishes.

Everyone who signed in with the old password is signed out at once. Then update the place
where the team keeps the password, and tell the staff privately. (The username is
`STAFF_USER`, changed the same way. Older copies of the site keep the old password, so keep
Vercel's **Deployment Protection** on, as the README says.)

### Add or close slots

In the **Slots** tab, one row is one slot: `date` typed like `2026-12-16`, `time` like `08:30`
(24-hour clock: 1:30 PM is `13:30`), `open` as `yes` or `no`, and `product` as `studio` or
`outdoor`. An empty `product` cell means `studio`.

- **How long a slot is.** The site does not set a length: a slot is a row, and the next row
  is the next slot. The slots at hand-over are 20 minutes apart, from 08:30 to 11:30 and
  from 13:00 to 17:00: 23 a day for each session. For another length, type other times.
  On 16 December 2026, 07:30, 08:00, 12:00 and 12:30 were added on 17 December for both sessions.
  Staff see the slots of a day in time order, wherever the row is in the tab.
- **Two sessions at the same time.** The same day and time can be in the tab twice, once
  with `studio` and once with `outdoor`. These are two slots, so two people can book that
  time, one in each session. If one crew does both sessions, give the two sessions
  different times.
- Add a row to add a slot.
- Set `open` to `no` to hide a slot from students (staff can also do this on **Schedule**:
  [Open or close a slot](#open-or-close-a-slot)). Staff can still put someone in it. A day
  whose slots are all `no` is not shown to students at all: use this for a rehearsal day
  (15 December 2026 was one, for the staff to try the whole booth).
- Before you change or delete a row, look at that slot on **Schedule**. If it shows a name,
  someone has booked it: move them first with [Change slot](#change-or-cancel-a-slot) and
  tell them.
- A row the site cannot read is skipped without a warning: for example a date or time typed
  another way, or a `product` that is not `studio`, `outdoor` or empty. If the same session,
  day and time is typed twice, the site uses the first row. After editing, check every day
  of both sessions on **Schedule**.
- To replace every slot at once (other days, other hours, another length), ask the
  maintainer: the README has a command that writes the whole grid
  ([README: Change the slots](https://github.com/Natawat-d/TASA_Photobooth_Jan27#change-the-slots)).

### The outdoor session

The site sells two kinds of session. The **Studio session** is always on offer. The
**Outdoor session** is on offer only while `outdoor_open` in the Settings tab says `yes`.

**To open the outdoor session:**

1. In the Settings tab, put its price in `outdoor_price`, its deposit in `outdoor_deposit`
   and what it includes in `outdoor_description`.
2. In the Slots tab, check that the rows with `outdoor` in `product` are the real outdoor
   days and times ([Add or close slots](#add-or-close-slots)).
3. Type `yes` in `outdoor_open`.
4. Open the home page and the slot page as a student: both sessions are there, each with
   its own price and deposit.

**To close it again,** type `no` in `outdoor_open`. Students then see the studio session
only. People who already have an outdoor slot keep it, and can still pay and upload their
slip. Staff can still give outdoor slots.

What the two sessions share, and what they do not:

| Each session has its own | Both share |
| --- | --- |
| Slots (the `product` column of the Slots tab) | The add-on prices and the booth-day extras |
| Price, deposit and description | The hold time, the late rule and the reminder |
| The shoot length the countdown starts from, and the printed photos it includes | |
| | The stations, the queue numbers and the queue board |
| | The props and poses, and the email texts |

- **One slot for each person.** A student books the studio session or the outdoor session,
  not both. Picking a slot in the other session gives up the first one. For someone who
  wants both shoots, add the second one as a walk-in under a name such as "Mali Srisuk
  (outdoor)" ([Add a walk-in](#add-a-walk-in), with **Google account email** left empty),
  and give that walk-in the second slot.
- **Different deposits.** When the two deposits are not the same, the site shows both, and
  each slip card says which amount it should show. A student who has already sent a slip
  can still press **Switch to …** on their page (same time): the slip card keeps the amount
  of their slip, and the rest is paid at the booth. For another time, staff move them
  ([Change or cancel a slot](#change-or-cancel-a-slot)).
- **Not offering the outdoor session at all:** leave `outdoor_open` at `no`. If you also
  delete the outdoor rows from the Slots tab, the **Outdoor** button on **Schedule** and
  the **Session** box on the cards go away.

### Full-price days

On a day listed in `full_price_days` (Settings tab), a slot is booked with the full price,
not the deposit: the session price plus the add-ons the student asked for when registering
(frames, extra prints). 17 December 2026 is one. At the booth they pay only for anything they
add.

- **What students see:** the day's tab says "· full price", the pay page is called
  **Pay to book** and shows the full amount ([picture](#pay-the-deposit-and-upload-the-slip)).
  When every day that can still be booked is a full-price day (from the evening of
  16 December 2026), the home page, the registration form and the booking page say
  **Pay the full price to book** and no longer mention a deposit.
- **What a booking paid is kept** in the Bookings tab, column `deposit_amount`, when the slip
  is sent or the payment is recorded. Changing an order later does not change it: the
  difference is paid at the booth.
- **Bookings made before the day was listed** keep what they paid or sent a slip for (the
  150 ฿ deposit) and pay the rest at the booth. A slot that is held but not paid yet asks for
  the full price.
- **Staff:** the slip card says "Full-price slip · should show … ฿". The box
  [**The deposit is paid…**](#confirm-a-held-slot-whose-deposit-came-another-way) records the
  full amount on that day, so take the full amount before you tick it. The customer card says
  **Paid to book**.
- **The emails** still say the deposit was received.

### Rules for editing the sheet safely

The site finds a row in **Customers**, **Bookings**, **Slips**, **Choices**, **Queue**,
**Stations**, **Sales**, **Stock** or **Bags** and then writes to it. If the rows move in that
moment, the write lands on the wrong row.

**Careful:** in those tabs, never sort, insert or delete rows, and never move columns, while
the site is in use. In **Bags**, a drop-off's number comes from its row: never delete or sort
rows there at all.

- To see the data sorted or filtered, use **Data → Filter views → Create new filter view**. It
  changes only what you see. The normal sort and filter change the sheet for everyone.
- Do not change what the site wrote, above all the code columns such as `id` and `status`.
  Fix details with **Edit details** and free a slot with **Cancel this booking**, in the staff
  console. Never delete a row to free a slot.
- Add your own columns only to the right of the existing ones. Keep row 1 (the headers) as it
  is in every tab.
- The sheet warns you before you change Customers, Bookings, Slips, Choices, Queue or
  Stations, or row 1 of the other tabs. If you did not mean to change anything, cancel.
- **Queue:** a person's queue number is the place of their line among that day's lines.
  Deleting or moving one line changes the number of everyone after it. Leave this tab alone.
- **Choices:** new props and poses are listed last. To change the order, change only the
  numbers in the `sort` column (lower comes first). Touch nothing else in that tab: the long
  texts beside it are the pictures.
- Keep the sheet's sharing **Restricted**: only the team and the service account. It holds
  names, phone numbers and payment slips.

### Open and close registration

In the Settings tab, type exactly `yes` in the `value` of `registration_open` to open, and
`no` to close. Do not delete this row: without it, the site counts registration as open.

While it is closed, the home page says "Registration is closed right now." Nobody can
register, pick or change a slot on the site. A student who already holds a slot can still
upload a slip, and staff can still give slots.

**Busy days.** Google lets the site read the sheet only about 60 times a minute, for
everyone together. Each student needs a few reads, so a few hundred students spread over an
hour is fine, but a hundred in the same few minutes is not: some will see "The system is
busy right now". So do not send the link to everyone at the same minute. Send it to one
group first (for example one program or one class), and to the next group a little later.
For a bigger limit, the maintainer must ask Google at least a week ahead
([README: Busy days](https://github.com/Natawat-d/TASA_Photobooth_Jan27#busy-days-googles-limit)).

### Decide as a team before the event

The site does not decide these. Agree on them and tell every staff member:

- **Refunds:** whether a deposit is paid back when a booking is cancelled, after a no-show,
  or after a slip was approved by mistake; and who pays it back.
- **People without a slot:** anyone who registered and did not pay can still come and be
  checked in. Decide whether they wait for a free moment between booked slots, and whether
  staff may take the deposit at the booth and give them a free slot
  ([Someone who has not paid the deposit](#someone-who-has-not-paid-the-deposit)).
- **Late arrivals:** what staff do when someone is more than 10 minutes late, and who phones
  the people on the **Not here yet** list.
- **Shoot length:** the slots are 20 minutes apart. As on the poster, a studio shoot is 10
  minutes (`shoot_minutes`) and an outdoor shoot is 20 (`outdoor_shoot_minutes`). If the
  real shoots differ, change these numbers and the texts in `package_description` and
  `outdoor_description`.
- **Outdoor session:** its deposit (150 ฿ at hand-over, the same as the studio's; the poster
  gives none), on which hours it is shot, and whether its crew works at the same time as the
  studio crew. The Slots tab offers both sessions at the same times. If one crew does both,
  delete the outdoor rows or the studio rows that clash.
- **Early bird:** the poster says "register" on 14 or 15 December; the site gives it for a
  deposit sent by the end of 15 December, and says so to students. On 16 December 2026 the
  organiser set the rule: everyone gets 1 free print, an Early Bird gets 2, added by the site at
  check-in, for both sessions.
- **Stations:** which stations the booth has, in which order, and who stands at each.
- **Props and poses:** what you offer, and who brings the props. If you offer none, remove
  the Props & pose station.
- **Names on the queue board:** numbers only, or first names too (`board_names`). The board
  is a public page.
- **Wrong amount:** what to do with a slip that shows more than the deposit, or the deposit
  of the other session.
- **Place and hours:** where the booth is and when it opens each day. The poster on the home
  page gives the days and the place. The opening hours are not on the site: tell students.
- **Extras:** what one unit of **Extra time** costs (`price_extra_time` is 100 ฿; one unit is
  5 minutes over, `extra_time_minutes`). External prints cost 50 ฿ each, as on the poster.
- **People:** who checks slips and how often; who makes the customers' photo folders, sends
  the photo emails and marks them as sent, and by when; who holds the booth phone and the
  staff password each day.

### First jobs for a new organiser

**At hand-over (14 December 2026)** the site and the sheet are like this:

- Registration is **open**: the outgoing team opened it on 13 December 2026.
- `package_price` is 299 and `deposit_amount` is 150. `promptpay_account_name` is set.
  `promptpay_qr_image` is `/promptpay.jpg`, a picture that is part of the site.
- The outdoor session is **open**: `outdoor_open` is `yes`. `outdoor_price` is 599 and
  `outdoor_description` says what the poster says. `outdoor_deposit` is 150, the same as the
  studio deposit: the poster gives no outdoor deposit, so check it with the team.
  `outdoor_included_prints` is 1 (since 16 December 2026).
- `early_bird_cutoff` is the end of 15 December 2026: the poster's early-bird days are 14
  and 15 December. `early_bird_offer` is `2 free printed photos` and `early_bird_prints`
  is 2; `included_prints` and `outdoor_included_prints` are 1 (the organiser's rule from
  16 December: 1 free print for everyone, 2 for an Early Bird). `price_external_print` is 50, as on the poster. `price_extra_time` is 100 (set by
  the organiser on 15 December; the poster gives no price).
- `contact` is empty.
- Reminder emails are on: `reminder_minutes` is 30. `shoot_minutes` is 10 and
  `outdoor_shoot_minutes` is 20. `extra_time_minutes` is 5.
- The stations (set on 15 December): **Register**, **Payment**, **Waiting area**, **Photo
  area** (the studio camera), **Outdoor photo** (the outdoor session's camera), **Photo
  printing**. Studio customers skip Outdoor photo; outdoor customers skip Photo area. **Props & pose** is switched off; **Edit stations** can bring it
  back. No props or poses have been added.
- The queue board is on and shows numbers only: `board_open` is `yes`, `board_names` is `no`.
- The **Staff** tab is empty: only the staff username and password open the staff console.
- The **Slots** tab holds 92 slots on the two booth days, 16 and 17 December 2026: 23 a day
  for each of the two sessions, 20 minutes apart, from 08:30 to 11:30 and from 13:00 to
  17:00. The days are the real ones. Nobody has checked the hours against the real booth
  hours yet.

Do these in order:

1. Get **Editor** access to the sheet ([Hand-over card](#hand-over-card)).
2. **Staff tab:** add your own Google account and the other organisers' first, then the staff
   ([Add a staff member](#add-a-staff-member)).
3. **Slots:** check the slots of both sessions against the real booth hours, and fix them
   ([Add or close slots](#add-or-close-slots)). Registration is open, so look
   on **Schedule** for slots that already have a name before you change anything.
4. **Contact:** fill in `contact`, for example the TASA WhatsApp or LINE.
5. **Prices:** check the prices and the deposits of both sessions on the home page against
   the poster, which is on the same page. The poster is a picture: it does not change when
   you change a price in the sheet. To put up another poster, ask the person who maintains
   the code (see *Change the poster* in the repository's README).
6. **Outdoor session:** it is open at 599 ฿ with a 150 ฿ deposit. Check the deposit, and
   check that the outdoor crew can shoot at every outdoor time in the Slots tab
   ([The outdoor session](#the-outdoor-session)). To stop offering it, type `no` in
   `outdoor_open`.
7. **Reminder and shoot length:** read `email_reminder_body` in the Settings tab, and check
   that `shoot_minutes` (10) and `outdoor_shoot_minutes` (20) are the real lengths.
8. **Sharing:** press **Share** on the sheet and look at **General access**. It must say
   **Restricted**. If it says **Anyone with the link**, change it to **Restricted**.
9. **Stations and props:** [set up the stations](#set-up-the-stations) the booth will have,
   and [add the props and poses](#add-props-and-poses) with a picture each. If you offer
   none, remove the Props & pose station.
10. **Queue board:** open https://tasa-photobooth.vercel.app/board on the screen you will use
   at the booth, and decide about `board_names`.
11. Agree on the list in [Decide as a team](#decide-as-a-team-before-the-event).
12. **One test booking** from start to finish with your own Google account, before you share
   the link: register, pick a slot, scan the QR with your banking app and check the account
   name (you can stop before paying), upload any picture as the slip, approve it on
    **Slips**, check that the email arrives with a reference number, type that number in the
    search box of **Customers**, and open the pass. Then press **Withdraw** and
    **Yes, withdraw** on your card. Your test stays in the sheet as **Cancelled**; that is
    fine, do not delete the row.
13. Share the link, group by group ([Busy days](#open-and-close-registration)).
14. Before the first photo email: set up the [Photos folder](#photos-folder).

After the event, follow
[README: After the event](https://github.com/Natawat-d/TASA_Photobooth_Jan27#after-the-event):
keep a private copy of the sheet if the association needs a record, delete the rows of the
Slips tab (keep row 1), and empty the Staff tab. Then have the
[staff password changed](#the-staff-username-and-password).

---

## 7. When something goes wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| "The system is busy right now. Please try again in a few seconds." | Too many people at the same minute. | Wait up to a minute and try again. If it happens often, share the link in groups ([Busy days](#open-and-close-registration)). |
| "You are doing that too often. Please wait a minute, then try again." | One account changed its registration, slot or slip more than 10 times in a minute. | Wait one minute, then try again. |
| A page that says **Something went wrong**, with **Try again** | The page could not load. | Press **Try again** after a few seconds. If it keeps happening, tell the maintainer. |
| A student says they paid, but the slot is gone | The time ran out before the slip was sent, and the slot went back to everyone. | Ask them to sign in, press **Pick a slot again**, choose a slot and upload the same slip. If they cannot, check their payment and [give a slot](#give-a-slot-to-someone-who-paid-another-way) with the box ticked. |
| A slip was approved by mistake | There is no button to take an approval back. The student already has the confirmation email. | On the card: **Change slot** → **Cancel this booking** → **Yes, cancel booking**. At once: **Give a slot**, the same time, box empty, **Put in this slot**. The slot is free between the two steps, so be quick; if someone takes it, choose another time. It is now held 24 hours for a new slip. Tell the student yourself. |
| A slip was rejected by mistake | The student got the rejection email. The slot is still held for 24 hours. | Ask the student to press **Upload a new slip** and send the same slip again. Then approve it. |
| A red **Email not sent** mark, or a red line in **Just decided** | Your decision is saved, but the student was not told. | Tell the student yourself, then press **Send the email again** ([details](#when-an-email-was-not-sent)). |
| A student says no email arrived | The email went to spam, or to a wrong address. | See [When an email was not sent](#when-an-email-was-not-sent), last part. |
| A student cannot sign in: "That Google account could not be used. Please try another one." | Google did not accept that account. | Ask them to use another Google account. |
| A student cannot sign in: "Sign-in is not set up correctly", or Google says "access blocked" | The site's sign-in setup has a problem. | Tell the maintainer. Meanwhile [add the student as a walk-in](#add-a-walk-in) with their Google account email and give them a slot. |
| A student says no reminder email came | The slot was booked, approved or moved less than 45 minutes before it started; or the email is in spam or went to a wrong address; or the slot is before 06:00 or after 22:00 and no staff console was open. | The booking is fine, and their pass is on their booking page. See [The reminder email](#the-reminder-email). |
| A red **Reminder not sent** on a booth-day row | The reminder email failed. | The site tries again by itself. If the slot is near, phone the person with **☎**. |
| A red **Reminder may not have gone out** | The site began to send the reminder and could not save the result. It is not sent again. | Phone the person with **☎** if they are not here in time. To make the site send it again, the organiser can empty that booking's `reminder_status` cell in the Bookings tab. |
| A row shows **☎** but no **WhatsApp** link | The site cannot tell which country the number is from. | Phone the number as typed, or ask for it with the country code and correct it with **Edit details**. |
| A person who paid shows **Owes** | The price changed after the order was saved, or less was paid than the order came to. | Open **Order & payment**, check the numbers and press **Save order**. |
| **Now shooting** counts **min over** in red | The shoot is longer than `shoot_minutes` (or `outdoor_shoot_minutes` for an outdoor shoot). | Press **Done** when the shoot ends. The order gets 1 **Extra time** for every started 5 minutes over ([Who is shooting and who is next](#who-is-shooting-and-who-is-next)). |
| The slot box says "There are no free outdoor session slots left." (or studio) | Every slot of the session that customer has is taken. | Add a row for that session in the Slots tab ([Add or close slots](#add-or-close-slots)), or choose the other session under **Session** if the student agrees. |
| **Now shooting** still shows someone who left | Nobody pressed **Done**. | Press **Done** in that box. |
| Someone at the booth is not on the **Booth day** list | The list shows only people with a slot on that day. | [Someone who is not on the list](#someone-who-is-not-on-the-list). |
| A staff member sees **This area is for TASA staff** | Their Google account is not in the Staff tab. | Add the exact email shown on that page to the Staff tab; about 5 seconds later they reload the page. Or they sign out and use the staff username and password. |
| "Wrong username or password." on the staff page | The username or password is not right. | Capitals matter in the password, not in the username. If the password was changed, ask the organiser for the new one. |
| "Too many wrong tries. Please wait 10 minutes, then try again." | 8 wrong tries from one internet connection (one Wi-Fi). | Wait 10 minutes. People already signed in are not affected, and a Google account in the Staff tab still works. |
| The staff page has no **Username** and **Password** boxes | The shared sign-in is switched off. | Use a Google account from the Staff tab, and tell the maintainer. |
| "No booking has the reference number TS-…" | The number was typed wrong, or that booking was cancelled. | Ask them to show the number. If it is right, search for the person by name. |
| A student says they registered and have no reference number | Registering gives none. The number comes when the deposit is approved. | Look at the card: if it says **Slip to check**, check the slip. If it says **No slot** or **Waiting for deposit**, they have not paid: they can pick a slot and pay, or come without a slot and pay everything at the booth. |
| A student asks why they are not Early Bird | They registered in time, but the deposit was sent later or not at all; or the slip is not approved yet. | [Early Bird](#early-bird). |
| "This slip was replaced or decided a moment ago. Please look again." | The customer sent a new slip for the order, or another staff member decided on it. | Press **↻**, then check the slip that is there now. |
| "Session 1 must be paid first: save …'s order, then approve their slip or take the money." | A new session needs the one before to be paid. | Save the order and approve their slip, or take the money. Then press **New session…** again. |
| "… already has a later session. Open that card." | Someone pressed **New session** on an older card. | Search for the name: the card with the highest **Session** number is the current one. |
| "…'s session 1 is not finished yet: its shoot must be done first." | A new session is only for someone whose shoot is done. | Press **Done** first. |
| A customer says "There is nothing to pay right now." | Their order is paid in full, or staff have not saved an order yet. | Open **Order & payment** on their card and check it. |
| A customer says "Staff have not accepted your deposit yet. Ask them to check it, or pay at the booth." | Their slot's deposit is not approved, so the slip for the order is refused: the same money could be counted twice. | Check their deposit slip on the card first, or take the money at the booth. |
| "That pass does not belong to anyone in the sheet." after scanning | The code on that pass matches nobody. | Search for the person by name in **Customers**. |
| "You have uploaded a slip too many times" or "You have changed your slot too many times" | One account can upload at most 10 slips and book at most 40 times. | Check their payment and [give a slot](#give-a-slot-to-someone-who-paid-another-way). |
| "This picture could not be opened" or "This picture is too detailed to upload" | The site could not read the slip picture. | Ask the student to choose a screenshot of the slip. |
| "The PromptPay QR is not on the site yet.", or a broken QR picture on the pay page | `promptpay_qr_image` is empty or wrong. | Organiser: fix it ([PromptPay QR](#promptpay-qr)). |
| A slot is missing on the site | The site cannot read its row, `open` is not `yes`, or you are looking at the other session. | On **Schedule**, press **Studio** or **Outdoor**. Then check the row in the Slots tab ([Add or close slots](#add-or-close-slots)). |
| Students see one session only, with no choice | `outdoor_open` is `no`, or the Slots tab has no outdoor slot that is open and still to come. | Organiser: [The outdoor session](#the-outdoor-session). |
| "You have already sent a slip for the other session, and its deposit is not the same. Please contact TASA to change session." | A student who has sent a slip tried to change to the session with another deposit. | Move them with **Change slot** and settle the difference ([Change or cancel a slot](#change-or-cancel-a-slot)). |
| A slip shows another amount than the card's "should show … ฿" | The student paid the deposit of the other session, or a wrong amount. | Follow what the team decided for a wrong amount ([Decide as a team](#decide-as-a-team-before-the-event)): reject it with a reason, or approve it and settle the difference at the booth. |
| "No photos folder is set yet" or "The photos folder could not be read" | The main photos folder is not connected. | Organiser: [Photos folder](#photos-folder). |
| "The … tab is missing the column …" | Someone changed row 1 of a tab. | Put the header back as it was, or tell the maintainer. |
| "Someone else has just moved them. Look at the board again before you press." | Another staff member moved that person a moment ago, and your screen had not caught up. | Your press changed nothing. The board updates: look where the person is now. |
| "They cannot be moved that way from where they are. Please refresh the page." | The person is no longer where your screen showed them. | Press **↻** and look again. |
| A person is in the wrong column of **Stations** | **Next** was pressed too early, or twice. | Press their name, then **← Back to …**. |
| A customer at the booth has no queue number | They are not checked in. | Press **Arrived** on their card or row. |
| A number is missing on the queue board | That person's check-in was undone, or they are finished. | Nothing. This is normal. |
| Someone shows a number from an earlier day | They were left on **Arrived** on that day. | Press **Undo**, then **Arrived**. |
| "2 people are at "…" right now. Move them on first." | You pressed **Remove** on a station with people at it. | Send them on with **Next**, then remove the station. |
| "There can be at most 12 stations. Remove one first." or "There is already a station called "…"." | The limit of stations, or a name that is in use. | Remove a station you do not use, or choose another name. |
| A column of **Stations** says "No props or poses are set up." | Nothing is on show in **Props**, but the props station is still there. | [Add props and poses](#add-props-and-poses), or remove that station with **Edit stations**. |
| A customer cannot save choices: "Your choices cannot be changed here now. Please tell the TASA staff at the booth." | Their shoot has started, or their booking is not confirmed. | Staff change the choices: press the name in **Stations**, then **Props & pose**. |
| "One of those choices is no longer offered. Please look at the list again." | A prop or pose was hidden while the person was choosing. | Reload the page and choose again. |
| The queue board says "The booth is not open today." on a booth day | The Slots tab has no slot with today's date. | Organiser: check the dates in the Slots tab ([Add or close slots](#add-or-close-slots)). |
| The queue board says "The queue board is switched off." | `board_open` is `no`. | Organiser: set it to `yes` in the Settings tab. |
| The queue board shows **Reconnecting…** and does not change | The screen has lost its internet connection. | Check the Wi-Fi, then reload the page. |
| A red line under the tabs ending "The list below may be out of date." | The console could not update the list. | Wait, then press **↻**. |
