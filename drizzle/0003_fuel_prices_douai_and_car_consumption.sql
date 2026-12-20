ALTER TABLE settings ADD COLUMN fuel_type TEXT NOT NULL DEFAULT 'gazole';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN conso_l100 REAL NOT NULL DEFAULT 6;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN usure_km REAL NOT NULL DEFAULT 0.23;
--> statement-breakpoint
CREATE TABLE fuel_cache (
  id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
