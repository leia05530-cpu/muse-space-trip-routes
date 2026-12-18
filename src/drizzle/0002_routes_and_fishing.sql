DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE profile (
  id INTEGER PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT '',
  home_base TEXT NOT NULL DEFAULT '',
  tank_l REAL NOT NULL DEFAULT 12,
  consumption REAL NOT NULL DEFAULT 3.5,
  walk_pref TEXT NOT NULL DEFAULT '公园绿荫'
);
--> statement-breakpoint
CREATE TABLE moto_trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  start_place TEXT NOT NULL DEFAULT '',
  end_place TEXT NOT NULL DEFAULT '',
  distance_km REAL NOT NULL,
  tank_l REAL NOT NULL,
  consumption REAL NOT NULL,
  start_fuel_pct REAL NOT NULL DEFAULT 100,
  reserve_l REAL NOT NULL DEFAULT 1.5,
  avg_speed REAL NOT NULL DEFAULT 55,
  rest_every_km REAL NOT NULL DEFAULT 90,
  notes TEXT NOT NULL DEFAULT '',
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE walk_routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  start_place TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL,
  duration_min INTEGER NOT NULL,
  distance_km REAL NOT NULL,
  pace TEXT NOT NULL DEFAULT '适中',
  stops_json TEXT NOT NULL DEFAULT '[]',
  favorite INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE fish_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  species TEXT NOT NULL,
  size_cm REAL NOT NULL,
  weight_g REAL,
  caught_date TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  bait TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#f97316',
  note TEXT NOT NULL DEFAULT '',
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
