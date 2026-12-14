-- Ordering demo, further modules: modifiers, serving hours, kitchen timing, outlets, feedback and preorders.
-- Still a demo: nothing here takes money, sends a message or stores a phone number.

ALTER TABLE shop_items ADD COLUMN modifiers TEXT NOT NULL DEFAULT '';          -- choices offered with the item, separated by |
ALTER TABLE shop_items ADD COLUMN serve_from TEXT;                              -- HH:MM, India time; NULL means all day
ALTER TABLE shop_items ADD COLUMN serve_until TEXT;
ALTER TABLE shop_order_lines ADD COLUMN modifiers TEXT NOT NULL DEFAULT '';
ALTER TABLE shop_orders ADD COLUMN preparing_at TEXT;                           -- when staff first picked the order up
ALTER TABLE shop_orders ADD COLUMN outlet TEXT NOT NULL DEFAULT 'Bengaluru';
ALTER TABLE shop_orders ADD COLUMN rating INTEGER CHECK (rating BETWEEN 1 AND 5);

CREATE TABLE shop_preorders (
  id            INTEGER PRIMARY KEY,
  shop          TEXT NOT NULL,
  code          TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  item_name     TEXT NOT NULL,
  qty           INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  pickup_date   TEXT NOT NULL,                                                  -- YYYY-MM-DD
  total_paise   INTEGER NOT NULL,
  advance_paise INTEGER NOT NULL,                                               -- simulated; no money is taken
  status        TEXT NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED', 'READY', 'COLLECTED')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_shop_preorders_shop ON shop_preorders(shop, pickup_date);

-- Sample modifiers. "Extra bacon" is lettered on BuCo.'s wall; the rest are placeholders for the demo.
UPDATE shop_items SET modifiers = 'Extra bacon|No egg' WHERE shop = 'buco' AND name = 'buco. Brekkie Bun';
UPDATE shop_items SET modifiers = 'Less spicy|Extra spicy' WHERE shop = 'buco' AND name = 'Omelette Kra Pao';
UPDATE shop_items SET modifiers = 'Extra cheese' WHERE shop = 'buco' AND name = 'Cheese Podi Pao';
UPDATE shop_items SET modifiers = 'Cut in half' WHERE shop = 'buco' AND name = 'Toastu';
UPDATE shop_items SET modifiers = 'Less spicy' WHERE shop = 'buco' AND name = 'Anda Kejriwal Toast';
