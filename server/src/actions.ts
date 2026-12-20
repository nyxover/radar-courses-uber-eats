import {
defineAction,
refreshData,
refreshStatus,
refreshStatusSchema,
z,
type ActionsModule,
type Ctx,
} from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const vehicleEnum = z.enum(["velo", "velo_elec", "scooter", "voiture"]);
const fuelEnum = z.enum(["gazole", "e10", "sp95", "sp98", "e85"]);
type FuelType = z.infer<typeof fuelEnum>;

const settingsSchema = z.object({
  pickupFee: z.number().min(0).max(20),
  dropoffFee: z.number().min(0).max(20),
  perKmProvince: z.number().min(0).max(5),
  perKmParis: z.number().min(0).max(5),
  minCourse: z.number().min(0).max(30),
  uberFeePct: z.number().min(0).max(50),
  cotisPct: z.number().min(0).max(60),
  cibleHNet: z.number().min(0).max(60),
  vehicle: vehicleEnum,
  vehicleCostKm: z.number().min(0).max(3),
  calibrationEnabled: z.boolean(),
  fuelType: fuelEnum,
  consoL100: z.number().min(1).max(30),
  usureKm: z.number().min(0).max(2),
});

type Settings = z.infer<typeof settingsSchema>;

// Grille officielle Uber France (page revenus livreurs, consultée le 20/12/2026) :
// 2 € prise en charge + 0,85 €/km en France (0,80 € Paris) + 1 € remise, frais Uber 5 %.
// Minimum 3 €/course. Cotisations prestations de services BIC 2026 : 21,2 %.
const DEFAULT_SETTINGS: Settings = {
  pickupFee: 2,
  dropoffFee: 1,
  perKmProvince: 0.85,
  perKmParis: 0.8,
  minCourse: 3,
  uberFeePct: 5,
  cotisPct: 21.2,
  cibleHNet: 10,
  vehicle: "velo_elec",
  vehicleCostKm: 0.08,
  calibrationEnabled: false,
  fuelType: "gazole",
  consoL100: 6,
  usureKm: 0.23,
};

const courseInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ"),
  prixPropose: z.number().min(0).max(200).nullable(),
  prixRecu: z.number().min(0).max(200),
  distanceKm: z.number().min(0).max(200),
  dureeMin: z.number().min(0).max(600),
  attenteRestoMin: z.number().min(0).max(300),
  attenteEntreMin: z.number().min(0).max(600),
  pourboire: z.number().min(0).max(100),
  prime: z.number().min(0).max(100),
  multiplicateur: z.number().min(0.5).max(5),
  vehicule: vehicleEnum,
  coutKm: z.number().min(0).max(3),
  note: z.string().trim().max(200),
});

const courseOut = z.object({
  id: z.number(),
  date: z.string(),
  prixPropose: z.number().nullable(),
  prixRecu: z.number(),
  distanceKm: z.number(),
  dureeMin: z.number(),
  attenteRestoMin: z.number(),
  attenteEntreMin: z.number(),
  pourboire: z.number(),
  prime: z.number(),
  multiplicateur: z.number(),
  vehicule: vehicleEnum,
  coutKm: z.number(),
  estimationGrille: z.number().nullable(),
  note: z.string(),
  net: z.number(),
  cycleMin: z.number(),
  netParHeureReel: z.number().nullable(),
});

type CourseRow = typeof schema.courses.$inferSelect;

function netOf(c: {
  prixRecu: number;
  pourboire: number;
  distanceKm: number;
  coutKm: number;
}, s: Settings): number {
  const fraisUber = (c.prixRecu * s.uberFeePct) / 100;
  const cotis = ((c.prixRecu + c.pourboire) * s.cotisPct) / 100;
  return c.prixRecu + c.pourboire - fraisUber - cotis - c.coutKm * c.distanceKm;
}

function cycleOf(c: { dureeMin: number; attenteRestoMin: number; attenteEntreMin: number }): number {
  return c.dureeMin + c.attenteRestoMin + c.attenteEntreMin;
}

function estimationGrille(
  s: Settings,
  distanceKm: number,
  multiplicateur: number,
  prime: number,
): number {
  const base = s.pickupFee + s.dropoffFee + s.perKmProvince * distanceKm;
  return Math.max(s.minCourse, base) * multiplicateur + prime;
}

async function loadSettings(ctx: Ctx): Promise<Settings> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  const row = rows[0];
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    pickupFee: row.pickupFee,
    dropoffFee: row.dropoffFee,
    perKmProvince: row.perKmProvince,
    perKmParis: row.perKmParis,
    minCourse: row.minCourse,
    uberFeePct: row.uberFeePct,
    cotisPct: row.cotisPct,
    cibleHNet: row.cibleHNet,
    vehicle: row.vehicle,
    vehicleCostKm: row.vehicleCostKm,
    calibrationEnabled: row.calibrationEnabled === 1,
    fuelType: row.fuelType ?? DEFAULT_SETTINGS.fuelType,
    consoL100: row.consoL100 ?? DEFAULT_SETTINGS.consoL100,
    usureKm: row.usureKm ?? DEFAULT_SETTINGS.usureKm,
  };
}

function toOut(row: CourseRow, s: Settings): z.infer<typeof courseOut> {
  const net = netOf(row, s);
  const cycle = cycleOf(row);
  return {
    id: row.id,
    date: row.date,
    prixPropose: row.prixPropose,
    prixRecu: row.prixRecu,
    distanceKm: row.distanceKm,
    dureeMin: row.dureeMin,
    attenteRestoMin: row.attenteRestoMin,
    attenteEntreMin: row.attenteEntreMin,
    pourboire: row.pourboire,
    prime: row.prime,
    multiplicateur: row.multiplicateur,
    vehicule: row.vehicule,
    coutKm: row.coutKm,
    estimationGrille: row.estimationGrille,
    note: row.note,
    net,
    cycleMin: cycle,
    netParHeureReel: cycle > 0 ? net / (cycle / 60) : null,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const a = sorted[mid - 1];
  const b = sorted[mid];
  return a !== undefined && b !== undefined ? (a + b) / 2 : null;
}

const statsSchema = z.object({
  count: z.number(),
  avgRecu: z.number().nullable(),
  avgPourboire: z.number().nullable(),
  avgDistanceKm: z.number().nullable(),
  avgCycleMin: z.number().nullable(),
  avgNet: z.number().nullable(),
  totalNet: z.number(),
  netParHeureReel: z.number().nullable(),
  brutParHeureReel: z.number().nullable(),
  calibrationFactor: z.number().nullable(),
  calibrationCount: z.number(),
  ecartMoyenPct: z.number().nullable(),
  parJour: z.array(
    z.object({
      date: z.string(),
      courses: z.number(),
      net: z.number(),
      brut: z.number(),
    }),
  ),
});

function computeStats(rows: CourseRow[], s: Settings): z.infer<typeof statsSchema> {
  const count = rows.length;
  if (count === 0) {
    return {
      count: 0,
      avgRecu: null,
      avgPourboire: null,
      avgDistanceKm: null,
      avgCycleMin: null,
      avgNet: null,
      totalNet: 0,
      netParHeureReel: null,
      brutParHeureReel: null,
      calibrationFactor: null,
      calibrationCount: 0,
      ecartMoyenPct: null,
      parJour: [],
    };
  }
  const sum = (fn: (r: CourseRow) => number) => rows.reduce((acc, r) => acc + fn(r), 0);
  const totalNet = sum((r) => netOf(r, s));
  const totalBrut = sum((r) => r.prixRecu + r.pourboire);
  const totalCycle = sum((r) => cycleOf(r));
  const ratios = rows
    .filter((r) => r.estimationGrille !== null && r.estimationGrille > 0)
    .map((r) => r.prixRecu / (r.estimationGrille as number));
  const byDay = new Map<string, { date: string; courses: number; net: number; brut: number }>();
  for (const r of rows) {
    const day = byDay.get(r.date) ?? { date: r.date, courses: 0, net: 0, brut: 0 };
    day.courses += 1;
    day.net += netOf(r, s);
    day.brut += r.prixRecu + r.pourboire;
    byDay.set(r.date, day);
  }
  const parJour = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  return {
    count,
    avgRecu: sum((r) => r.prixRecu) / count,
    avgPourboire: sum((r) => r.pourboire) / count,
    avgDistanceKm: sum((r) => r.distanceKm) / count,
    avgCycleMin: totalCycle / count,
    avgNet: totalNet / count,
    totalNet,
    netParHeureReel: totalCycle > 0 ? totalNet / (totalCycle / 60) : null,
    brutParHeureReel: totalCycle > 0 ? totalBrut / (totalCycle / 60) : null,
    calibrationFactor: median(ratios),
    calibrationCount: ratios.length,
    ecartMoyenPct:
      ratios.length > 0
        ? (ratios.reduce((a, b) => a + b, 0) / ratios.length - 1) * 100
        : null,
    parJour,
  };
}

/* ---------- Prix du carburant autour de Douai ----------
   Source officielle : flux instantané prix-carburants (data.economie.gouv.fr),
   stations dans un rayon de 8 km autour de Douai (50.371, 3.079).
   Testé le 20/12/2026 : 18 stations, gazole entre 1,79 € et 2,10 €. */

const fuelPriceSchema = z.object({
  median: z.number(),
  min: z.number(),
  max: z.number(),
  count: z.number(),
  latestMaj: z.string().nullable(),
});

const fuelPayloadSchema = z.object({
  centre: z.string(),
  radiusKm: z.number(),
  stations: z.number(),
  prices: z.object({
    gazole: fuelPriceSchema.nullable(),
    e10: fuelPriceSchema.nullable(),
    sp95: fuelPriceSchema.nullable(),
    sp98: fuelPriceSchema.nullable(),
    e85: fuelPriceSchema.nullable(),
  }),
});

type FuelPayload = z.infer<typeof fuelPayloadSchema>;

const FUEL_FIELDS: Record<FuelType, { prix: string; maj: string }> = {
  gazole: { prix: "gazole_prix", maj: "gazole_maj" },
  e10: { prix: "e10_prix", maj: "e10_maj" },
  sp95: { prix: "sp95_prix", maj: "sp95_maj" },
  sp98: { prix: "sp98_prix", maj: "sp98_maj" },
  e85: { prix: "e85_prix", maj: "e85_maj" },
};

async function fetchFuelPrices(signal: AbortSignal): Promise<FuelPayload> {
  const params = new URLSearchParams({
    limit: "100",
    select:
      "ville,cp,gazole_prix,gazole_maj,e10_prix,e10_maj,sp95_prix,sp95_maj,sp98_prix,sp98_maj,e85_prix,e85_maj",
    where: "within_distance(geom, geom'POINT(3.079 50.371)', 8km)",
  });
  const url = `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?${params.toString()}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Flux carburant indisponible (${res.status}).`);
  const body = (await res.json()) as { results?: Record<string, unknown>[] };
  const rows = body.results ?? [];
  if (rows.length === 0) throw new Error("Aucune station trouvée autour de Douai.");

  const prices = {} as FuelPayload["prices"];
  (Object.keys(FUEL_FIELDS) as FuelType[]).forEach((fuel) => {
    const fields = FUEL_FIELDS[fuel];
    const values: number[] = [];
    let latestMaj: string | null = null;
    for (const row of rows) {
      const prix = row[fields.prix];
      if (typeof prix === "number" && prix > 0.4 && prix < 4) {
        values.push(prix);
        const maj = row[fields.maj];
        if (typeof maj === "string" && (latestMaj === null || maj > latestMaj)) {
          latestMaj = maj;
        }
      }
    }
    const med = median(values);
    prices[fuel] =
      med === null
        ? null
        : {
            median: med,
            min: Math.min(...values),
            max: Math.max(...values),
            count: values.length,
            latestMaj,
          };
  });

  return { centre: "Douai", radiusKm: 8, stations: rows.length, prices };
}

async function loadFuel(ctx: Ctx): Promise<{ fuel: FuelPayload | null; fetchedAt: string | null }> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.fuelCache).where(eq(schema.fuelCache.id, 1));
  const row = rows[0];
  if (!row) return { fuel: null, fetchedAt: null };
  try {
    const parsed = fuelPayloadSchema.safeParse(JSON.parse(row.payload));
    return {
      fuel: parsed.success ? parsed.data : null,
      fetchedAt: row.fetchedAt.toISOString(),
    };
  } catch {
    return { fuel: null, fetchedAt: row.fetchedAt.toISOString() };
  }
}

const FUEL_REFRESH_KEY = "fuel-douai";

async function refreshFuel(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  try {
    await refreshData(ctx, FUEL_REFRESH_KEY, {
      label: "prix du carburant",
      fetch: (signal) => fetchFuelPrices(signal),
      save: async (payload) => {
        const values = { id: 1, payload: JSON.stringify(payload), fetchedAt: new Date() };
        const existing = await db.select().from(schema.fuelCache).where(eq(schema.fuelCache.id, 1));
        if (existing[0]) {
          await db.update(schema.fuelCache).set(values).where(eq(schema.fuelCache.id, 1));
        } else {
          await db.insert(schema.fuelCache).values(values);
        }
      },
    });
  } catch {
    // refreshData a enregistré l'échec ; on renvoie le dernier relevé connu.
  }
  const { fuel, fetchedAt } = await loadFuel(ctx);
  return { fuel, fetchedAt, status: await refreshStatus(ctx, FUEL_REFRESH_KEY) };
}

export const Actions = {
  getState: defineAction({
    description:
      "Renvoie les réglages du radar, l'historique des courses, les statistiques calculées et le dernier relevé des prix du carburant autour de Douai.",
    request: z.object({}),
    response: z.object({
      settings: settingsSchema,
      courses: z.array(courseOut),
      stats: statsSchema,
      fuel: fuelPayloadSchema.nullable(),
      fuelFetchedAt: z.string().nullable(),
      fuelStatus: refreshStatusSchema,
    }),
    async handler(ctx) {
      const settings = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.courses)
        .orderBy(desc(schema.courses.date), desc(schema.courses.id))
        .limit(500);
      const { fuel, fetchedAt } = await loadFuel(ctx);
      return {
        settings,
        courses: rows.map((r) => toOut(r, settings)),
        stats: computeStats(rows, settings),
        fuel,
        fuelFetchedAt: fetchedAt,
        fuelStatus: await refreshStatus(ctx, FUEL_REFRESH_KEY),
      };
    },
  }),

  refreshFuel: defineAction({
    description:
      "Met à jour les prix du carburant autour de Douai depuis le flux officiel data.economie.gouv.fr et renvoie le relevé (médiane par carburant).",
    request: z.object({}),
    response: z.object({
      fuel: fuelPayloadSchema.nullable(),
      fuelFetchedAt: z.string().nullable(),
      fuelStatus: refreshStatusSchema,
    }),
    async handler(ctx) {
      const { fuel, fetchedAt, status } = await refreshFuel(ctx);
      ctx.invalidateQueries();
      return { fuel, fuelFetchedAt: fetchedAt, fuelStatus: status };
    },
  }),

  saveSettings: defineAction({
    description:
      "Enregistre les réglages du radar : grille tarifaire, frais Uber, cotisations, cible nette par heure, véhicule et calibration.",
    request: settingsSchema,
    response: z.object({ settings: settingsSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        id: 1,
        pickupFee: args.pickupFee,
        dropoffFee: args.dropoffFee,
        perKmProvince: args.perKmProvince,
        perKmParis: args.perKmParis,
        minCourse: args.minCourse,
        uberFeePct: args.uberFeePct,
        cotisPct: args.cotisPct,
        cibleHNet: args.cibleHNet,
        vehicle: args.vehicle,
        vehicleCostKm: args.vehicleCostKm,
        calibrationEnabled: args.calibrationEnabled ? 1 : 0,
        fuelType: args.fuelType,
        consoL100: args.consoL100,
        usureKm: args.usureKm,
      };
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      if (existing[0]) {
        await db.update(schema.settings).set(values).where(eq(schema.settings.id, 1));
      } else {
        await db.insert(schema.settings).values(values);
      }
      ctx.invalidateQueries();
      return { settings: args };
    },
  }),

  addCourse: defineAction({
    description:
      "Ajoute une course réelle à l'historique avec prix reçu, distance, temps, attente, pourboire et prime ; l'estimation de grille est figée pour la calibration.",
    request: courseInput,
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const settings = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const [inserted] = await db
        .insert(schema.courses)
        .values({
          ...args,
          estimationGrille: estimationGrille(
            settings,
            args.distanceKm,
            args.multiplicateur,
            args.prime,
          ),
        })
        .returning({ id: schema.courses.id });
      if (!inserted) throw new Error("Impossible d'enregistrer la course.");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateCourse: defineAction({
    description: "Modifie une course de l'historique et recalcule son estimation de grille.",
    request: courseInput.extend({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const settings = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const { id, ...rest } = args;
      await db
        .update(schema.courses)
        .set({
          ...rest,
          estimationGrille: estimationGrille(
            settings,
            rest.distanceKm,
            rest.multiplicateur,
            rest.prime,
          ),
        })
        .where(eq(schema.courses.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCourse: defineAction({
    description: "Supprime une course de l'historique.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.courses).where(eq(schema.courses.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
