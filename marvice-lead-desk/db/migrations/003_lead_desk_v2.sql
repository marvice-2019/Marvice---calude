-- Lead Desk v2: prospect queue, evidence statuses, public audit, offer, reports, approvals, sends, follow-ups.
-- The v1 desk tables held local fixtures only. They are rebuilt here; `npm run setup` reseeds them.
-- demo_responses and audit_log are kept (replies stored against a dropped prospect go with it).

DROP TABLE drafts;
DROP TABLE evidence;
DROP TABLE contacts;
DROP TABLE prospects;

CREATE TABLE prospects (
  id              INTEGER PRIMARY KEY,
  business_name   TEXT NOT NULL,
  -- Company domain, lower-cased, no "www.". One record per domain.
  domain          TEXT CHECK (domain IS NULL OR domain = lower(trim(domain))),
  website         TEXT,
  sector          TEXT NOT NULL DEFAULT 'other',
  city            TEXT NOT NULL DEFAULT '',
  area            TEXT,
  offering        TEXT NOT NULL DEFAULT 'marvice' CHECK (offering IN ('marvice','conxyou')),
  stage           TEXT NOT NULL DEFAULT 'RESEARCHING'
                  CHECK (stage IN ('RESEARCHING','NOT_A_FIT','HOLD','QUALIFIED','DRAFTED','APPROVED','SENT','REPLIED','CALL_BOOKED','WON','CLOSED')),
  -- Existing clients and live proposals are skipped unless the owner overrides for this one record.
  relationship    TEXT NOT NULL DEFAULT 'NONE' CHECK (relationship IN ('NONE','EXISTING_CLIENT','LIVE_PROPOSAL')),
  override_reason TEXT,
  override_at     TEXT,
  origin          TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('fixture','import','manual')),
  next_action     TEXT,
  -- Private working notes. Never shown in a report, email or export of public contacts.
  private_notes   TEXT,
  demo_path       TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX idx_prospects_domain ON prospects(domain) WHERE domain IS NOT NULL;
CREATE UNIQUE INDEX idx_prospects_demo_path ON prospects(demo_path) WHERE demo_path IS NOT NULL;
CREATE INDEX idx_prospects_stage ON prospects(stage);

-- Public business contacts only: what a business publishes about itself, with where it was read.
CREATE TABLE contacts (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  name        TEXT,
  role        TEXT,
  email       TEXT CHECK (email IS NULL OR email = lower(trim(email))),
  phone       TEXT,
  profile_url TEXT CHECK (profile_url IS NULL OR profile_url = lower(trim(profile_url))),
  source_url  TEXT,
  checked_at  TEXT,
  origin      TEXT NOT NULL DEFAULT 'researched' CHECK (origin IN ('researched','imported')),
  -- A way to reach someone is only stored with where it came from and when.
  CHECK ((email IS NULL AND phone IS NULL AND profile_url IS NULL) OR (source_url IS NOT NULL AND checked_at IS NOT NULL))
);
CREATE UNIQUE INDEX idx_contacts_email ON contacts(email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX idx_contacts_profile ON contacts(profile_url) WHERE profile_url IS NOT NULL;
CREATE INDEX idx_contacts_prospect ON contacts(prospect_id);

-- One row per claim.
CREATE TABLE evidence (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  topic       TEXT NOT NULL,
  claim       TEXT NOT NULL,
  -- What was directly seen, in plain words. Empty when nothing could be checked.
  observed    TEXT,
  -- A comparable figure or date, when the claim has one. Used to flag contradictions.
  value       TEXT,
  status      TEXT NOT NULL CHECK (status IN ('VERIFIED_OBSERVATION','REPORTED_BY_SOURCE','INFERENCE','NOT_VERIFIED')),
  confidence  TEXT CHECK (confidence IS NULL OR confidence IN ('high','medium','low')),
  publisher   TEXT,
  source_url  TEXT,
  checked_at  TEXT NOT NULL,
  reason      TEXT,
  -- 1 = a dated record of what was seen then, not a live reading.
  historical  INTEGER NOT NULL DEFAULT 0,
  CHECK (
    (status = 'VERIFIED_OBSERVATION' AND observed IS NOT NULL AND source_url IS NOT NULL AND publisher IS NOT NULL)
    OR (status = 'REPORTED_BY_SOURCE' AND observed IS NOT NULL AND publisher IS NOT NULL)
    OR (status = 'INFERENCE' AND observed IS NOT NULL AND reason IS NOT NULL)
    OR (status = 'NOT_VERIFIED' AND observed IS NULL AND value IS NULL AND reason IS NOT NULL)
  )
);
CREATE INDEX idx_evidence_prospect ON evidence(prospect_id, topic);

-- The public audit checklist. A check is scored only when it rests on evidence.
CREATE TABLE audit_checks (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  area        TEXT NOT NULL CHECK (area IN ('website','listings','social','competitors')),
  key         TEXT NOT NULL,
  label       TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'NOT_CHECKED'
              CHECK (status IN ('NOT_CHECKED','WORKS','GAP','NOT_VERIFIED','NEEDS_OWNER_ACCESS','NOT_APPLICABLE')),
  evidence_id INTEGER REFERENCES evidence(id) ON DELETE SET NULL,
  note        TEXT,
  impact      TEXT,
  fix         TEXT,
  verify      TEXT,
  priority    INTEGER NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 3),
  UNIQUE (prospect_id, key),
  CHECK (status NOT IN ('WORKS','GAP') OR evidence_id IS NOT NULL),
  CHECK (status <> 'GAP' OR (impact IS NOT NULL AND fix IS NOT NULL AND verify IS NOT NULL)),
  CHECK (status NOT IN ('NOT_VERIFIED','NEEDS_OWNER_ACCESS') OR note IS NOT NULL)
);

CREATE TABLE competitors (
  id            INTEGER PRIMARY KEY,
  prospect_id   INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  locality      TEXT NOT NULL,
  source_url    TEXT NOT NULL,
  journey_notes TEXT NOT NULL,
  checked_at    TEXT NOT NULL
);

-- One paid scope per lead, tied to its biggest gap. A price is shown only once approved.
CREATE TABLE offers (
  prospect_id    INTEGER PRIMARY KEY REFERENCES prospects(id) ON DELETE CASCADE,
  gap_check_id   INTEGER REFERENCES audit_checks(id) ON DELETE SET NULL,
  scope_title    TEXT NOT NULL,
  scope_body     TEXT NOT NULL,
  first_step     TEXT NOT NULL,
  not_to_do      TEXT NOT NULL DEFAULT '',
  plan_30        TEXT NOT NULL DEFAULT '',
  plan_60        TEXT NOT NULL DEFAULT '',
  plan_90        TEXT NOT NULL DEFAULT '',
  limitations    TEXT NOT NULL DEFAULT '',
  price_text     TEXT,
  price_approved INTEGER NOT NULL DEFAULT 0
);

-- Client references Marvice may name. Nothing is shown unless approved, and only where it applies.
CREATE TABLE client_references (
  id          INTEGER PRIMARY KEY,
  client_name TEXT NOT NULL,
  summary     TEXT NOT NULL,
  sectors     TEXT NOT NULL DEFAULT 'all',
  approved    INTEGER NOT NULL DEFAULT 0
);

-- A generated report is kept as the exact bytes that were previewed, so an attachment cannot drift.
CREATE TABLE reports (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  sha256      TEXT NOT NULL,
  pdf         BLOB NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE drafts (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('cover_email','audit_email','linkedin','instagram')),
  sender      TEXT NOT NULL,
  to_json     TEXT NOT NULL DEFAULT '[]',
  cc_json     TEXT NOT NULL DEFAULT '[]',
  bcc_json    TEXT NOT NULL DEFAULT '[]',
  subject     TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  body_html   TEXT,
  report_id   INTEGER REFERENCES reports(id),
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_drafts_prospect ON drafts(prospect_id);

-- An approval is of one exact version: the payload is frozen here with its hash.
CREATE TABLE approvals (
  id           INTEGER PRIMARY KEY,
  draft_id     INTEGER NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
  version      INTEGER NOT NULL,
  hash         TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  approved_by  TEXT NOT NULL,
  approved_at  TEXT NOT NULL
);
CREATE INDEX idx_approvals_draft ON approvals(draft_id);

-- One row per attempt to send one approved payload. The key is that payload's hash, so it can leave once.
CREATE TABLE sends (
  id                  INTEGER PRIMARY KEY,
  draft_id            INTEGER NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
  idempotency_key     TEXT NOT NULL UNIQUE,
  status              TEXT NOT NULL CHECK (status IN ('PENDING','SENT','FAILED','UNCERTAIN')),
  provider_message_id TEXT,
  outcome             TEXT,
  attempts            INTEGER NOT NULL DEFAULT 1,
  started_at          TEXT NOT NULL,
  finished_at         TEXT
);

CREATE TABLE follow_ups (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  -- Calendar date in Asia/Kolkata, YYYY-MM-DD.
  due_date    TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  note        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DONE')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  done_at     TEXT
);
CREATE INDEX idx_follow_ups_due ON follow_ups(status, due_date);

-- What each row of an imported sheet became. Duplicates are recorded here and create nothing.
CREATE TABLE import_rows (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL,
  file_name   TEXT NOT NULL,
  row_number  INTEGER NOT NULL,
  company     TEXT,
  outcome     TEXT NOT NULL CHECK (outcome IN ('NEW_COMPANY','NEW_CONTACT','DUPLICATE','INVALID')),
  detail      TEXT NOT NULL,
  prospect_id INTEGER REFERENCES prospects(id) ON DELETE SET NULL
);
