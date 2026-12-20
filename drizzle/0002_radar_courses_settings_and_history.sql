DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY,
  pickup_fee REAL NOT NULL,
  dropoff_fee REAL NOT NULL,
  per_km_province REAL NOT NULL,
  per_km_paris REAL NOT NULL,
  min_course REAL NOT NULL,
  uber_fee_pct REAL NOT NULL,
  cotis_pct REAL NOT NULL,
  cible_h_net REAL NOT NULL,
  vehicle TEXT NOT NULL,
  vehicle_cost_km REAL NOT NULL,
  calibration_enabled INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  prix_propose REAL,
  prix_recu REAL NOT NULL,
  distance_km REAL NOT NULL,
  duree_min REAL NOT NULL,
  attente_resto_min REAL NOT NULL,
  attente_entre_min REAL NOT NULL,
  pourboire REAL NOT NULL,
  prime REAL NOT NULL,
  multiplicateur REAL NOT NULL,
  vehicule TEXT NOT NULL,
  cout_km REAL NOT NULL,
  estimation_grille REAL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
