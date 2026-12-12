-- Marvice Lead Desk: initial schema.
-- Rules enforced here rather than in application code wherever SQLite can express them.

CREATE TABLE prospects (
  id            INTEGER PRIMARY KEY,
  business_name TEXT NOT NULL,
  sector        TEXT NOT NULL CHECK (sector IN ('education','food','b2b','clinic','corporate_gifting','other')),
  city          TEXT NOT NULL,
  offering      TEXT NOT NULL CHECK (offering IN ('marvice','conxyou')),
  website       TEXT,
  status        TEXT NOT NULL DEFAULT 'NEW'
                CHECK (status IN ('NEW','RESEARCHING','READY','CONTACTED','HOLD','LIVE_PROPOSAL','EXISTING_CLIENT','CLOSED')),
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_prospects_status ON prospects(status);
CREATE INDEX idx_prospects_city_sector ON prospects(city, sector);

CREATE TABLE contacts (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  name        TEXT,
  role        TEXT,
  -- Stored lower-cased and trimmed. NULL means no verified address; never guess one.
  email       TEXT CHECK (email IS NULL OR email = lower(trim(email))),
  source_url  TEXT,
  checked_at  TEXT,
  -- An email address is only allowed with the source it was read from and when.
  CHECK (email IS NULL OR (source_url IS NOT NULL AND checked_at IS NOT NULL))
);
-- One contact address belongs to one record: blocks duplicate contacts.
CREATE UNIQUE INDEX idx_contacts_email ON contacts(email) WHERE email IS NOT NULL;
CREATE INDEX idx_contacts_prospect ON contacts(prospect_id);

-- Every researched fact (rating, headcount, post count, ad status, gap, price...) is one row.
CREATE TABLE evidence (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  value       TEXT,
  status      TEXT NOT NULL CHECK (status IN ('VERIFIED','NOT_VERIFIED')),
  reason      TEXT,
  source_url  TEXT,
  checked_at  TEXT NOT NULL,
  -- VERIFIED needs a value and its source. NOT_VERIFIED needs the reason and carries no value.
  CHECK (
    (status = 'VERIFIED' AND value IS NOT NULL AND source_url IS NOT NULL)
    OR
    (status = 'NOT_VERIFIED' AND value IS NULL AND reason IS NOT NULL)
  )
);
CREATE INDEX idx_evidence_prospect ON evidence(prospect_id);

CREATE TABLE drafts (
  id            INTEGER PRIMARY KEY,
  prospect_id   INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  channel       TEXT NOT NULL CHECK (channel IN ('email','linkedin','instagram')),
  sender        TEXT NOT NULL,
  to_json       TEXT NOT NULL DEFAULT '[]',
  cc_json       TEXT NOT NULL DEFAULT '[]',
  subject       TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  -- SHA-256 of sender, recipients, cc, subject, body and attachments at the moment of approval.
  approved_hash TEXT,
  approved_at   TEXT,
  sent_at       TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_drafts_prospect ON drafts(prospect_id);

CREATE TABLE audit_log (
  id        INTEGER PRIMARY KEY,
  at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  action    TEXT NOT NULL,
  entity    TEXT NOT NULL,
  entity_id INTEGER,
  detail    TEXT
);
