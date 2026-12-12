# Marvice Lead Desk

A local-first lead desk for Marvice Media Private Limited. It handles one prospect at a time, keeps the evidence behind every claim, and will not send anything that has not been approved exactly as written.

This is the **workspace setup only**: database, safety rules, mocked integrations and a status page. Research, drafting and review screens are not built yet.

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
| `npm run build` / `npm run start` | Production build and local start |

`http://127.0.0.1:3000/api/health` reports the mode, sender status and integration state.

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
  db/seeds/demo.json        five fictional prospects (.example domains only)
  scripts/migrate.ts, seed.ts
  src/lib/config.ts         mode and sender settings
  src/lib/db.ts, migrate.ts, seed.ts
  src/lib/drafts.ts         drafts and approval tied to exact content
  src/lib/send.ts           the single send gate
  src/lib/eligibility.ts    who to skip
  src/lib/access.ts         local-only unless an admin login is set
  src/proxy.ts              applies access.ts to every request
  src/integrations/         types.ts (boundaries), mocks.ts, index.ts (DEMO or LIVE)
  src/app/                  status page and /api/health
  tests/                    35 tests, no live account needed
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

## Data

The database is one file, `data/lead-desk.sqlite`. To back it up, copy that file while the app is stopped. To start over, delete it and run `npm run setup`.
