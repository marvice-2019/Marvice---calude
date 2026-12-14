# Marvice Lead Desk

A local-first lead desk for Marvice Media Private Limited. It handles one prospect at a time, keeps the evidence behind every claim, and will not send anything that has not been approved exactly as written.

What is built: the full demo flow from prospect queue to approved email, with mocked integrations. Import, evidence, public audit, report PDF, drafts, approval, the send gate, follow-ups and Excel export all work locally. Nothing is connected to a live account, and in DEMO nothing can be sent.

## Run it

Requires Node.js 22 or newer.

```bash
cd marvice-lead-desk
npm run setup      # install, create the SQLite database, load the demo leads and BuCo.
npm run dev        # http://127.0.0.1:3000 (localhost only)
```

| Command | What it does |
| --- | --- |
| `npm run setup` | Install dependencies, apply migrations, load the five fictional leads and the BuCo. record |
| `npm run dev` | Start the app on `127.0.0.1:3000` |
| `npm run check` | Lint, typecheck and tests together |
| `npm run lint` / `typecheck` / `test` | Each check on its own |
| `npm run db:reset` | Delete the local database and rebuild it from the fixtures |
| `npm run db:migrate` / `db:seed` | Apply pending migrations / load fixtures into an empty database |
| `npm run db:import -- <file>` | Add leads from a JSON file in the shape of `db/prospects/buco.json` |
| `npm run build` / `npm run start` | Production build and local start |

`http://127.0.0.1:3000/api/health` reports the mode, sender status and integration state.

Migration `003` replaces the first version's lead tables. An existing local database from before it loses its old leads and drafts; run `npm run db:reset` to start clean.

## Screens

| Address | What it is |
| --- | --- |
| `/` | Queue: Next Lead, counts, search and filters, leads ranked best first with strongest signal, open questions and one next action |
| `/prospects/<id>` | One lead: stage, public contacts, private notes, and the Evidence, Audit, Offer, Draft and Follow-up tabs |
| `/prospects/<id>/report` | Report preview in navy and gold, then generate, open or download the PDF |
| `/drafts/<id>` | Approval screen: exact sender, To, CC, BCC, subject, message, attachment name and hash; Approve, Send, recovery and Edit |
| `/follow-ups` | Reminder queue by Asia/Kolkata date, with a read-only reply check |
| `/import` | Upload an `.xlsx` or a Google Sheets CSV export |
| `/export` | Downloads the Excel workbook: Leads, Evidence, Follow-up Queue, Outreach Log |
| `/demo/buco` | Concept website for BuCo. with a reply form |

## The workflow, as tested

1. Open `/`. BuCo. and Demo Lakeside Academy are at the top of the queue; HOLD, existing-client and live-proposal leads are marked "Not in queue".
2. Open BuCo. The Evidence tab lists each claim with publisher, link, check date, what was seen, confidence and status. The December 12 audit is marked historical.
3. Audit tab: 28 checks across website, listings, social and two competitors. Score counts verified checks only (3 of 4, 75%); coverage is shown separately (4 of 28, 14%). A failed check is Not verified, never a gap.
4. Offer tab: one paid scope tied to the biggest verified gap. No price is shown until you mark one approved.
5. Report: preview, then Generate. The PDF bytes are stored with their SHA-256.
6. Draft tab: cover email with the PDF, the audit email, or a LinkedIn or Instagram message. Social drafts refuse links and pricing and are copy-only.
7. Approval screen: Approve freezes that one version. Editing the body, a recipient or the attachment creates a new version and cancels the approval.
8. Send: refused in DEMO. In LIVE it needs the verified sender and a valid approval, sends once per approved version, and logs the provider message ID. An uncertain send is held until Sent Items is checked.
9. Follow-up tab: set a date; nothing is sent automatically.

BuCo. has no verified email on record, so its cover email can be drafted and previewed but not approved. Demo Lakeside Academy (fictional) has one, so use it to walk the approval and send steps.

### Import rules

Columns are matched by header name (company, website, city, sector, contact name, role, email, phone, profile URL, stage, notes). Existing records are never changed. A row whose company domain, email or profile URL already exists is logged as a duplicate and skipped. Imported contacts are labelled as not re-checked. Notes go to private notes, which never appear in the report, drafts or export.

## BuCo. concept demo

`/demo/buco` is a pitch concept, not BuCo.'s website. It carries a visible "Concept by Marvice Media" ribbon and footer.

- Design: BuCo.'s own red wall, cream and mustard; Fraunces set heavy with a light italic, and Hanken Grotesk. The hero is a 3D fan of three film loops with a floating plate; the scroll then turns a ring of the nine breakfast dishes, a reel of six kitchen film loops (only the front one plays) and a sideways bakehouse shelf. All motion is CSS 3D driven by one small client file (`Motion.tsx`); with reduced motion the page lies flat, and no film plays by itself.
- Film: nine short silent loops (1.4 MB in total) cut from BuCo.'s two public reels by `scripts/prepare-buco-clips.sh`. Only food, hands and the room are shown; no shot shows a face. The one quoted line is the caption spoken in BuCo.'s reel with The Conservatory.
- Four stills of the place (outside, counter, a table, the logo wall) are cut from BuCo.'s 8 AM reel; none shows a person.
- A second batch of screenshots (same day) added BuCo.'s round logo, the profile facts shown on the page ("8AM to 9PM", "Closed on Tuesdays", "From Mangalore with love", the handle buco.blr, "Artisanal bakehouse | Cafe") and ten bakehouse items named as lettered on the posts. Photos showing guests or staff are not used.
- It uses only what appears in the Instagram screenshots supplied on 2026-12-12: dish names, "Breakfast at buco. 8AM onwards", "Weekends at buco. We have a special brunch menu!!" and "Mangalore-based BuCo. opens in Bengaluru".
- No prices, descriptions, address, phone, hours or Instagram handle were added, because none were verified.
- The photographs belong to BuCo. They are cropped from the supplied screenshots for a private pitch. **Get BuCo.'s permission before this page is shown anywhere public.**
- The photographs are committed and served at buco.marvice.tech by Yuvaraj's decision on 2026-12-12. They remain BuCo.'s property; remove them from the repository and the site if BuCo. objects. They can be rebuilt from the original screenshots with `python3 scripts/prepare-buco-photos.py <folder>` (needs Pillow).
- The BuCo. lead record (`db/prospects/buco.json`) is a fixture built from the 12 December audit. It holds the Instagram profile as the only public contact, no email or phone, and marks every observation as historical. Do not place an order or contact BuCo. from this app.

## BuCo. ordering demo

A working demonstration of online ordering for the pitch. Nothing in it is real: no order reaches BuCo. and no money moves.

| Address | Who | What it shows |
| --- | --- | --- |
| `/demo/buco/order` | Public | Menu with photos, basket, checkout (dine in with table number, or pick up) |
| `/demo/buco/order?table=5` | Public | The same menu as opened from a table's QR code |
| `/demo/buco/order/pay/<code>` | Public | Simulated payment step with a pass and a fail button |
| `/demo/buco/order/<code>` | Public | Live order tracking: New, Preparing, Ready, Completed |
| `/demo/buco/manage` | Public, by Yuvaraj's decision | Outlet dashboard: order board, totals and best sellers; menu with bulk upload; printable QR codes. The page says it is open only for the demo and would be a staff-only admin area when live  Further tabs added 2026-12-14: Kitchen display, Preorders, Guests with a repeat-offer preview, Reports (by hour, dish, table, outlet, time to start, ratings), and a demo switch between Owner, Manager and Counter views. Dish options and serving hours are set on the Menu tab |
| `/demo/buco/order/preorder` | Public | Bakehouse preorder for a later day. The advance is simulated; no phone number or payment detail is asked for |
| `/demo/buco/manage/ticket/<code>` | Public | Printable kitchen slip for one demo order |
| `/demo/buco/modules` | Public, by Yuvaraj's decision (2026-12-14) | "Choose your modules" pick-list for BuCo.: built modules link to the demo, proposed ones (aggregator dashboard, payments, WhatsApp, forecasting) are labelled proposed. Ticks stay in the reviewer's browser and can be copied as text; nothing is sent and no price or date is shown |
| `/demo/buco/walkthrough` | Public, by Yuvaraj's decision (2026-12-14) | BuCo Table Ordering walkthrough for a prospect: a diner view and a staff view of one sample order for Table 07. State lives only in the reviewer's browser; it never touches the database, the ordering demo or any outside service. `node scripts/buco-walkthrough-pack.mjs` checks the flow in a browser and writes screenshots and a PDF product pack to `data/buco-walkthrough-pack/` |

- **Prices:** only the Brekkie Bun price (₹350) was readable on BuCo.'s own menu in their reel. Every other price is a placeholder and is labelled "sample" on screen. Prices the outlet sets in the dashboard are labelled as such.
- **Payment:** the pay page stands in for a gateway's hosted checkout. Connecting a real one (Razorpay, PhonePe or similar) needs BuCo.'s own merchant account and is paid build work. No card or UPI details are ever asked for.
- **Bulk menu update:** upload a `.csv` or `.xlsx` with the columns `name`, `category`, `price`, `photo`, plus the photo files it names (jpg, png or webp, up to 3 MB each). Existing names are updated, new names are added, bad rows are counted and skipped. Photos are stored beside the database.
- **Order totals** are always priced from the menu table on the server, never from the browser.
- **Sample orders:** the dashboard can add 12 orders marked "Sample" so the board and totals can be shown in use. They are never presented as real customers.
- **The dashboard is open to anyone with the link.** Anyone can change the demo menu or upload a photo. "Reset the whole demo" on the Orders tab restores the original menu and deletes orders and uploaded photos. Uploads are limited to image files of 3 MB, 80 stored in total.
- **Limits on the public page:** 60 orders an hour, orders older than 7 days are deleted, and the order form asks only for a first name.

## Modes

| | DEMO (default) | LIVE |
| --- | --- | --- |
| Data | Fictional fixtures | Your real prospects |
| Integrations | Mocked | Real adapters, once connected |
| External reads | None | Allowed |
| External sends | Always refused | One at a time, each after your approval |

Set the mode with `APP_MODE` in `.env.local`. An unknown value stops the app rather than guessing.

## File map

```
marvice-lead-desk/
  CLAUDE.md                 operating rules for every Claude session
  .env.example              settings template, no values
  db/migrations/            001 to 003; 003 is the current lead desk schema
  db/seeds/demo.json        five fictional leads (.example domains only)
  db/prospects/buco.json    the BuCo. acceptance fixture
  scripts/                  migrate, seed, reset, import, prepare-buco-photos.py
  src/lib/stages.ts         the eleven stages and who may enter outreach
  src/lib/evidence.ts       evidence rows, statuses, contradictions
  src/lib/audit.ts          the audit checklist, score and coverage
  src/lib/prospects.ts      lead detail, ranking, next lead, offer, notes
  src/lib/report.ts         report content and the PDF
  src/lib/drafts.ts         drafts, payload hash, approval
  src/lib/send.ts           the single send gate, recovery, reply check
  src/lib/followups.ts      reminders in Asia/Kolkata
  src/lib/importer.ts       .xlsx and CSV import with duplicate checks
  src/lib/exporter.ts       the Excel workbook
  src/lib/access.ts         local-only unless an admin login is set
  src/integrations/         types.ts (boundaries), mocks.ts, index.ts (DEMO or LIVE)
  src/app/(desk)/           Lead Desk screens and their form actions
  src/app/demo/buco/        BuCo. concept site and its reply form
  src/lib/shop.ts           ordering demo: menu, orders, simulated payment, bulk menu update
  src/app/demo/buco/manage/ outlet dashboard (open demo)
  tests/                    64 tests, no live account needed
  data/                     local SQLite file (git-ignored)
```

## Connecting integrations later

Nothing is connected today. In LIVE mode every adapter reports "not connected" instead of quietly using mock data.

General steps, the same for each integration:

1. Copy `.env.example` to `.env.local`. That file is git-ignored.
2. Put the values in `.env.local` yourself. **Do not paste them into chat, a commit, a test or a fixture.**
3. Ask for the matching adapter to be built behind the interface in `src/integrations/types.ts`.
4. Restart the app and check `/api/health`.

| Integration | What you will need | Settings |
| --- | --- | --- |
| Microsoft Outlook (send as yuvarajgs@marvice.in) | A Microsoft Entra app registration in the Marvice tenant with Microsoft Graph `Mail.Send` and `Mail.Read` for that mailbox (send with HTML and attachment, look up Sent Items by the idempotency key, read replies), granted by a tenant admin | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, then `OUTLOOK_SENDER_VERIFIED=true` after a test you approve |
| Public search and page retrieval | An API key from the search provider you choose | `SEARCH_API_KEY` |
| Excel export and sheet import | Nothing external; upload an `.xlsx` or a CSV export, download the workbook | none |
| Google Sheets live import (optional, read-only; the CSV export already works) | A Google service account with view access to the one sheet, and its key file saved outside the repo | `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON_PATH` |

The sender is fixed to `yuvarajgs@marvice.in`. If it is not verified, sending is refused. No other sender is tried.

Also still needed from you, not from an integration: approved client references (none are stored, so the report says so), an approved price per offer, two local competitors per audit, and a public email for BuCo. before its email can be approved.

LinkedIn and Instagram are never connected. Drafts for those channels are text for you to copy and send yourself.

## Deployment

Deployed on Coolify at **https://buco.marvice.tech** from this folder's `Dockerfile` (branch `claude/marvice-lead-desk-setup-x3dxyi`).

| Address | Who can open it |
| --- | --- |
| `https://buco.marvice.tech/` and `/demo/buco` | Anyone: the BuCo. concept site |
| `https://buco.marvice.tech/desk` | Asks for the admin login (user `admin`), then opens the lead desk |
| Every other desk address | Admin login only |

- `ADMIN_PASSWORD` is set in Coolify (application, Environment Variables). Read or change it there; it is not in Git or chat. Without it the app refuses every request from the domain.
- The deployment runs in `APP_MODE=DEMO`: no email can be sent from it.
- The database lives on a Coolify volume mounted at `/app/data`, so leads and replies survive redeploys. Back it up from Coolify before any risky change.
- Coolify's health check uses `/demo/buco`, because every other address needs the login.
- Locally nothing changes: `npm run dev` still binds to `127.0.0.1` with no login.

## Data

The database is one file, `data/lead-desk.sqlite`. To back it up, copy that file while the app is stopped. To start over, delete it and run `npm run setup`.
