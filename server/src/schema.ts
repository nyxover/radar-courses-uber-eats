import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  pickupFee: real("pickup_fee").notNull(),
  dropoffFee: real("dropoff_fee").notNull(),
  perKmProvince: real("per_km_province").notNull(),
  perKmParis: real("per_km_paris").notNull(),
  minCourse: real("min_course").notNull(),
  uberFeePct: real("uber_fee_pct").notNull(),
  cotisPct: real("cotis_pct").notNull(),
  cibleHNet: real("cible_h_net").notNull(),
  vehicle: text("vehicle", {
    enum: ["velo", "velo_elec", "scooter", "voiture"],
  }).notNull(),
  vehicleCostKm: real("vehicle_cost_km").notNull(),
  calibrationEnabled: integer("calibration_enabled").notNull(),
  fuelType: text("fuel_type", {
    enum: ["gazole", "e10", "sp95", "sp98", "e85"],
  }).notNull(),
  consoL100: real("conso_l100").notNull(),
  usureKm: real("usure_km").notNull(),
});

// Dernier relevé des prix du carburant autour de Douai (flux officiel
// data.economie.gouv.fr), un seul enregistrement id=1.
export const fuelCache = sqliteTable("fuel_cache", {
  id: integer("id").primaryKey(),
  payload: text("payload").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

export const courses = sqliteTable("courses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  prixPropose: real("prix_propose"),
  prixRecu: real("prix_recu").notNull(),
  distanceKm: real("distance_km").notNull(),
  dureeMin: real("duree_min").notNull(),
  attenteRestoMin: real("attente_resto_min").notNull(),
  attenteEntreMin: real("attente_entre_min").notNull(),
  pourboire: real("pourboire").notNull(),
  prime: real("prime").notNull(),
  multiplicateur: real("multiplicateur").notNull(),
  vehicule: text("vehicule", {
    enum: ["velo", "velo_elec", "scooter", "voiture"],
  }).notNull(),
  coutKm: real("cout_km").notNull(),
  estimationGrille: real("estimation_grille"),
  note: text("note").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
