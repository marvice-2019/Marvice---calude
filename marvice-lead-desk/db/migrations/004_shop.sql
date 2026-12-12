-- Ordering demo for a concept site: a menu, orders and their lines.
-- Nothing here takes real money. payment_status PAID_DEMO means the simulated payment step was passed.

CREATE TABLE shop_items (
  id           INTEGER PRIMARY KEY,
  shop         TEXT NOT NULL,
  name         TEXT NOT NULL,
  category     TEXT NOT NULL,
  price_paise  INTEGER NOT NULL CHECK (price_paise > 0),
  -- menu: read off the brand's own menu. sample: a placeholder for the demo. owner: set by the brand in the dashboard.
  price_source TEXT NOT NULL DEFAULT 'sample' CHECK (price_source IN ('menu', 'sample', 'owner')),
  photo        TEXT,
  available    INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1)),
  sort         INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX idx_shop_items_name ON shop_items(shop, lower(name));

CREATE TABLE shop_orders (
  id             INTEGER PRIMARY KEY,
  shop           TEXT NOT NULL,
  code           TEXT NOT NULL UNIQUE,
  customer_name  TEXT NOT NULL,
  mode           TEXT NOT NULL CHECK (mode IN ('DINE_IN', 'PICKUP')),
  table_no       INTEGER,
  total_paise    INTEGER NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'CARD', 'COUNTER')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('PENDING', 'PAID_DEMO', 'FAILED', 'PAY_AT_COUNTER')),
  status         TEXT NOT NULL CHECK (status IN ('AWAITING_PAYMENT', 'NEW', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  sample         INTEGER NOT NULL DEFAULT 0 CHECK (sample IN (0, 1)),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_shop_orders_shop ON shop_orders(shop, created_at);

CREATE TABLE shop_order_lines (
  id          INTEGER PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES shop_orders(id) ON DELETE CASCADE,
  item_id     INTEGER REFERENCES shop_items(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  qty         INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20),
  price_paise INTEGER NOT NULL
);
CREATE INDEX idx_shop_order_lines_order ON shop_order_lines(order_id);

-- BuCo. menu. Names are as written on BuCo.'s posts. Only the Brekkie Bun price (350) was readable on
-- BuCo.'s own menu in their reel; every other price is a sample for the demo and is labelled so on screen.
INSERT INTO shop_items (shop, name, category, price_paise, price_source, photo, sort) VALUES
  ('buco', 'buco. Brekkie Bun',      'Breakfast', 35000, 'menu',   '/demo/buco/brekkie-bun.jpg', 1),
  ('buco', 'Anda Kejriwal Toast',    'Breakfast', 30000, 'sample', '/demo/buco/anda-kejriwal-toast.jpg', 2),
  ('buco', 'Desi Kimchi Omelette',   'Breakfast', 30000, 'sample', '/demo/buco/desi-kimchi-omelette.jpg', 3),
  ('buco', 'Toastu',                 'Breakfast', 30000, 'sample', '/demo/buco/toastu.jpg', 4),
  ('buco', 'Anna Banana',            'Breakfast', 30000, 'sample', '/demo/buco/anna-banana.jpg', 5),
  ('buco', 'Omelette Kra Pao',       'Breakfast', 30000, 'sample', '/demo/buco/omelette-kra-pao.jpg', 6),
  ('buco', 'Cheese Podi Pao',        'Breakfast', 30000, 'sample', '/demo/buco/cheese-podi-pao.jpg', 7),
  ('buco', 'French Vanilla',         'Breakfast', 30000, 'sample', '/demo/buco/french-vanilla.jpg', 8),
  ('buco', 'Berryamma',              'Breakfast', 30000, 'sample', '/demo/buco/berryamma.jpg', 9),
  ('buco', 'Mr. Bobs',               'Bakehouse', 20000, 'sample', '/demo/buco/bake-mr-bobs.jpg', 10),
  ('buco', 'Naughty Bob',            'Bakehouse', 20000, 'sample', '/demo/buco/bake-naughty-bob.jpg', 11),
  ('buco', 'The Grinch',             'Bakehouse', 20000, 'sample', '/demo/buco/bake-the-grinch.jpg', 12),
  ('buco', 'Chicken Pad Kra Pao Bun','Bakehouse', 20000, 'sample', '/demo/buco/bake-chicken-pad-kra-pao-bun.jpg', 13),
  ('buco', 'Motte Roast Bun',        'Bakehouse', 20000, 'sample', '/demo/buco/bake-motte-roast-bun.jpg', 14),
  ('buco', 'Kimchi Korean Bun',      'Bakehouse', 20000, 'sample', '/demo/buco/bake-kimchi-korean-bun.jpg', 15),
  ('buco', 'Chilly Cheese Toast',    'Bakehouse', 20000, 'sample', '/demo/buco/bake-chilly-cheese-toast.jpg', 16),
  ('buco', 'Roast Chicken Sandwich', 'Bakehouse', 20000, 'sample', '/demo/buco/bake-roast-chicken-sandwich.jpg', 17),
  ('buco', 'The Fun-Gui',            'Bakehouse', 20000, 'sample', '/demo/buco/bake-the-fun-gui.jpg', 18),
  ('buco', 'The Cucu Sandwich',      'Bakehouse', 20000, 'sample', '/demo/buco/bake-the-cucu-sandwich.jpg', 19);
