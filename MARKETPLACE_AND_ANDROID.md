# Customer app, online payments and the Play Store

This file explains what the customer app is, how the money moves, and exactly what is left for **you** to do before real customers use it.
The owner app and every existing booking link are unchanged; everything here is additive.

## 1. What was built

| Part | Where | What it does |
|---|---|---|
| **Shops near me** | `/explore` | Customers allow their location and see listed shops nearest first (distance, area, "from ₹X", Book, Directions). Works without location too (A to Z). Search by name/area, distance filter. **Booking uses the existing shop/barber pages**, so slots, offers, memberships and loyalty all behave as before. |
| **Owner listing** | Dashboard → Catalogue → "Customer app" | Owner taps "Use my current location" and switches "Show me in the customer app" on. A shop is never listed without a location. |
| **Customer login** | `/explore/account` | Mobile number + 6-digit SMS code (no passwords). My bookings (upcoming/past), cancel, log out. |
| **Pay online** | Booking page, only when the shop has it on | "Pay at the shop" (default, unchanged) or "Pay ₹X online". Online needs the SMS login so the phone is verified. |
| **Automatic commission** | Razorpay Route | Customer pays ₹500 → Razorpay credits ₹485 to the shop's linked account and ₹15 stays with you. |
| **Owner payments card** | Dashboard → Catalogue → "Online payments" | Owner switches online payments on/off (only once the admin has activated the account) and sees earnings. |
| **Admin payments** | `/admin/payments` | Commission this month / all time, every payment, and the form where you link a shop's Razorpay account. |

### The money
- Amounts are whole **paise**; the split is `commission = round(price × 3%)`, `shop = price − commission` (`src/lib/money.ts`, tested). ₹500 → ₹15 + ₹485. 3% is `PLATFORM_FEE_PERCENT`; one shop can have its own % in `/admin/payments`.
- **Razorpay's own fee (about 2% + 18% GST on it) is NOT included in the 3%.** By default (`GATEWAY_FEE_BORNE_BY=platform`) you pay it from your 3%, so you keep only about ₹3–4 of the ₹15. Set `GATEWAY_FEE_BORNE_BY=shop` to take the estimated fee out of the shop's share instead. **Decide this before launch.**
- Your commission is taxable income (GST on it is your accountant's matter).
- **Refund rule:** any cancellation (by the customer, the shop, or the public cancel page) refunds the **full amount** and takes the shop's share back with it. No-show and completed visits are not refunded. Cancelling is allowed until 30 minutes before the time, as before.

### How a payment flows (and why it is safe)
1. Customer taps Pay → server **holds the seat** (10 minutes) and creates a Razorpay order that carries the split. Nothing is booked yet.
2. Razorpay window → customer pays. Browser reports back (`/api/customer/payments/verify`: signature + the gateway is asked directly for amount/state) **and** Razorpay calls the webhook. Whichever arrives first creates the booking; the other is a no-op (atomic, tested with 8 simultaneous calls → one booking).
3. Closed the window → the seat is released at once. Never paid → freed as soon as anyone views that barber's slots again (and by the daily job).
4. Paid after the hold expired → the seat is re-taken if still free, otherwise the customer is **refunded in full** automatically.
5. A paid payment whose booking never got created (crash) is refunded by the daily job. A refund that fails is retried by the daily job (or the 5-minute job on Pro).

## 2. Before going live (your tasks)

**Razorpay** (needs a registered business and a bank account in its name)
1. Create the account; ask Razorpay to enable **Route** (marketplace payouts). Use **test mode** keys first.
2. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` in Vercel.
3. Dashboard → Webhooks: URL `https://yourdomain.com/api/webhooks/razorpay`, secret = `RAZORPAY_WEBHOOK_SECRET`, events **payment.captured, order.paid, refund.processed**. Keep **auto-capture** on.
4. For each shop: Route → Linked accounts → create it and finish KYC in Razorpay. Then `/admin/payments` → paste the `acc_…` id, set **Active**. The shop can now switch "Accept online payments" on.
5. **Do one real test-mode payment end to end, and one refund, before using live keys.** (The code was tested against a stand-in for Razorpay, not the real service. The two calls to check are the order with `transfers` and the refund with `reverse_all`.)
6. **Vercel plan:** the Hobby plan only allows cron jobs once a day and is for non-commercial use. Abandoned payment seats are therefore freed whenever customers view slots (and by the daily job, which also refunds paid-but-unbooked payments and retries failed refunds). `/api/cron/payments` exists for a more frequent trigger: on **Vercel Pro** add `{ "path": "/api/cron/payments", "schedule": "*/5 * * * *" }` to `vercel.json`, or call it from any free scheduler with the header `Authorization: Bearer $CRON_SECRET`. Once you take real money, move to Pro (Hobby terms exclude commercial use).

**SMS login codes**
1. Register with an SMS provider (MSG91) and get an OTP template approved under **DLT** (TRAI rule for India). 
2. Set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`. The request in `src/lib/sms.ts` follows MSG91's v5 OTP API from documentation; send a test to a real phone before launch.
3. Each SMS costs about ₹0.15–0.30 (check current price). Limits already in place: 5 codes / 10 min and 12 / day per number, 20 / hour per network, 5 wrong tries per code, 30 s between sends.

**Play Store: two apps from one website (Trusted Web Activities)**
Both apps open the same live site. Only the start page and the package name differ.

| | Owner app | Customer app |
|---|---|---|
| Start URL | `/dashboard` (manifest `/manifest.json`) | `/explore` (manifest `/customer-manifest.json`) |
| Name | BarberSaaS | BarberBook (change in `public/customer-manifest.json`) |
| Package | e.g. `com.yourco.barber` | e.g. `com.yourco.barberbook` (**cannot be changed after publishing**) |
| Extra answers in Bubblewrap | notifications: yes | notifications: yes, **location delegation: yes**, Play Billing: **no** |

1. Site live on your domain over HTTPS (`NEXT_PUBLIC_APP_URL` set).
2. Per app: `npx @bubblewrap/cli init --manifest=https://yourdomain.com/<manifest>` then `bubblewrap build` (needs JDK 17+; it can download the Android SDK). It makes a `.aab` and a **keystore: back it up, keep it out of git, you cannot update the app without it.**
3. In Play Console turn on **Play App Signing** and copy the **SHA-256 certificate fingerprint** it shows. Set `ANDROID_APPS="com.yourco.barber=AA:BB:…;com.yourco.barberbook=CC:DD:…"` in Vercel and redeploy. Check `https://yourdomain.com/.well-known/assetlinks.json` lists both. If it is wrong the app shows a browser address bar.
4. Play Console ($25 once): store listing, screenshots, 1024×500 feature graphic, privacy policy URL, data-safety form, content rating. A new personal account must run a closed test (about 12 testers, 14 days) before production.
5. Privacy policy must say: location is used only to find nearby shops and is not stored (the server rounds it to ~100 m and never saves it); phone number is kept for login and bookings; payments are processed by Razorpay.
6. Play Billing is **not required**: barber visits are real-world services.
7. The customer app currently reuses the owner app's icons. Give it its own icon set (`/icon-*.png` entries in `public/customer-manifest.json`) before publishing.

## 3. Known limits (decisions for later)
- **Memberships:** a customer with a prepaid membership who chooses "Pay online" is charged anyway. Online payment is only offered for fixed-price services; if a shop sells memberships, tell them.
- Paid bookings skip the spin-wheel and loyalty stamp screen, and are not counted against the admin's monthly link limit.
- Online payment needs a fixed price. "Starting from" and "Ask shop" services are pay-at-shop only.
- Customer-app texts exist in English and Hindi; Gujarati and Marathi fall back to English until translated.
- Shops are listed only if the owner sets a location. Existing shops need to do that once.
- Linking a shop's bank account is a manual admin step in Razorpay (by design: KYC states are handled by Razorpay's dashboard, not re-built here).
- No map picture: cards give distance and a "Directions" link that opens the phone's map app (no map service key or cost).

## 4. How it was tested
- Unit tests (`npm test`): money split, OTP, signatures, geo maths, Digital Asset Links.
- A local database plus a stand-in Razorpay: 69 server checks (split, webhook replays, forged signatures, wrong amount, abandoned/late payments, lost seat, refunds and retries, races) and 42 checks in a real Chrome (discovery, paying, My bookings, cancel/refund, owner and admin screens).
- **Not tested** (needs your accounts or a device): the real Razorpay service, a real SMS, the Android builds.
