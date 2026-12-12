# Marvice Lead Desk

A local-first lead desk for Marvice Media Private Limited. It handles one prospect at a time, keeps the evidence behind every claim, and will not send anything that has not been approved exactly as written.

What is built: the database and safety rules, mocked integrations, the working screens (prospect list, one-prospect view, draft review and approval) and one concept demo site for a prospect (BuCo.). Live integrations are not connected.

## Run it

Requires Node.js 22 or newer.

```bash
cd marvice-lead-desk
npm run setup      # install, create the SQLite database, load demo fixtures
npm run dev        # http://127.0.0.1:3000 (localhost only)
```

| Command | What it does |
| --- | --- |
| `npm run setup` | Install dependencies, apply migrations, load the fictional demo data |
| `npm run dev` | Start the app on `127.0.0.1:3000` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no output files |
| `npm run test` | Vitest |
| `npm run check` | Lint, typecheck and tests together |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Load demo fixtures (does nothing if prospects already exist) |
| `npm run db:import:buco` | Add the BuCo. prospect record and link it to its demo page |
| `npm run db:import -- <file>` | Add prospects from any JSON file in the same shape |
| `npm run build` / `npm run start` | Production build and local start |

`http://127.0.0.1:3000/api/health` reports the mode, sender status and integration state.

## Screens

| Address | What it is |
| --- | --- |
| `/` | Prospect list: status, evidence counts, who is eligible, who has a demo site and replies |
| `/prospects/<id>` | One prospect: status, evidence with source links and check times, contacts, demo site and its replies, drafts, new draft |
| `/drafts/<id>` | Review sheet showing exactly what will go out, with Approve, Send and Edit |
| `/demo/buco` | Concept website for BuCo. with a reply form |

How the pieces connect:

1. A prospect record can carry a demo page (`demo_path`). The prospect view links to it.
2. A reply left on the demo page is stored against that prospect and shows on the prospect view and in the list.
3. An email draft can only be addressed to a contact whose email is already verified on that prospect. CC starts blank.
4. Approve records the draft exactly as shown. Any edit afterwards cancels the approval.
5. Send goes through the single send gate. In DEMO it is always refused.
6. LinkedIn and Instagram drafts have no Send button. They are text to copy.

## BuCo. concept demo

`/demo/buco` is a pitch concept, not BuCo.'s website. It carries a visible "Concept by Marvice Media" ribbon and footer.

- Design: paper and ink, Fraunces and Hanken Grotesk, a tilting 3D hero plate and a scroll-turned ring of the nine dishes. All motion is CSS 3D driven by one small client file (`Motion.tsx`); with reduced motion the page lies flat as a plain list.
- A second batch of screenshots (same day) added BuCo.'s round logo, the profile facts shown on the page ("8AM to 9PM", "Closed on Tuesdays", "From Mangalore with love", the handle buco.blr, "Artisanal bakehouse | Cafe") and ten bakehouse items named as lettered on the posts. Photos showing guests or staff are not used.
- It uses only what appears in the Instagram screenshots supplied on 2026-12-12: dish names, "Breakfast at buco. 8AM onwards", "Weekends at buco. We have a special brunch menu!!" and "Mangalore-based BuCo. opens in Bengaluru".
- No prices, descriptions, address, phone, hours or Instagram handle were added, because none were verified.
- The photographs belong to BuCo. They are cropped from the supplied screenshots for a private pitch. **Get BuCo.'s permission before this page is shown anywhere public.**
- The photographs are **not in Git**, because this repository is public. `public/demo/buco/*.jpg` and `*.webp` are git-ignored. On a fresh copy the page shows no pictures until you rebuild them from the original screenshots: `python3 scripts/prepare-buco-photos.py <folder with IMG_5463.jpeg ... IMG_5488.jpeg and IMG_5490.png>` (needs Pillow).
- The BuCo. prospect record (`db/prospects/buco.json`) holds no contact and records every fact as Not verified with the reason.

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
  db/migrations/001_init.sql  schema: prospects, contacts, evidence, drafts, audit_log
  db/migrations/002_demo_sites.sql  demo page link and replies
  db/seeds/demo.json        five fictional prospects (.example domains only)
  db/prospects/buco.json    the BuCo. prospect record, nothing verified yet
  scripts/migrate.ts, seed.ts, import.ts
  src/lib/config.ts         mode and sender settings
  src/lib/db.ts, migrate.ts, seed.ts
  src/lib/prospects.ts      prospect list and detail, status, recording evidence
  src/lib/draft-input.ts    checks draft forms: verified recipients only
  src/lib/responses.ts      stores replies from demo pages
  src/lib/drafts.ts         drafts and approval tied to exact content
  src/lib/send.ts           the single send gate
  src/lib/eligibility.ts    who to skip
  src/lib/access.ts         local-only unless an admin login is set
  src/proxy.ts              applies access.ts to every request
  src/integrations/         types.ts (boundaries), mocks.ts, index.ts (DEMO or LIVE)
  src/app/(desk)/           Lead Desk screens and their form actions
  src/app/demo/buco/        BuCo. concept site and its reply form
  src/app/api/health/       status endpoint
  public/demo/buco/         photographs and round plate cut-outs, local only, git-ignored
  scripts/prepare-buco-photos.py  rebuilds those photographs from the screenshots
  tests/                    48 tests, no live account needed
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
| Microsoft Outlook (send as yuvarajgs@marvice.in) | A Microsoft Entra app registration in the Marvice tenant with Microsoft Graph `Mail.Send` permission for that mailbox, granted by a tenant admin | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, then `OUTLOOK_SENDER_VERIFIED=true` after a test you approve |
| Public search and page retrieval | An API key from the search provider you choose | `SEARCH_API_KEY` |
| Excel export | Nothing external; it writes a local `.xlsx` file | none |
| Google Sheets import (optional, read-only) | A Google service account with view access to the one sheet, and its key file saved outside the repo | `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON_PATH` |

The sender is fixed to `yuvarajgs@marvice.in`. If it is not verified, sending is refused. No other sender is tried.

LinkedIn and Instagram are never connected. Drafts for those channels are text for you to copy and send yourself.

## Deployment

Not deployed, and not meant to be yet. The app listens on `127.0.0.1` only. If it is ever placed behind a domain, set `ADMIN_PASSWORD` first: without it, every request arriving on a non-local host gets HTTP 403. With it, every request needs HTTP Basic auth (user `admin`). Put HTTPS in front of it, since Basic auth alone does not encrypt.

The demo pages sit behind the same check as the Lead Desk. To show a demo to a prospect at a public address, it should be published as its own small site, separate from the CRM, after the prospect has agreed to the use of their name and photographs.

## Data

The database is one file, `data/lead-desk.sqlite`. To back it up, copy that file while the app is stopped. To start over, delete it and run `npm run setup`.
