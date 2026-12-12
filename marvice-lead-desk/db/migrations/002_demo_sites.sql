-- Links a prospect to a concept demo page served by this app, and stores
-- what the prospect writes back from that page. Response text is untrusted data.

ALTER TABLE prospects ADD COLUMN demo_path TEXT;
CREATE UNIQUE INDEX idx_prospects_demo_path ON prospects(demo_path) WHERE demo_path IS NOT NULL;

CREATE TABLE demo_responses (
  id          INTEGER PRIMARY KEY,
  prospect_id INTEGER NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  contact     TEXT NOT NULL,
  message     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_demo_responses_prospect ON demo_responses(prospect_id);
