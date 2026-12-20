import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshStatusLine, SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
Bar,
BarChart,
CartesianGrid,
Cell,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Settings = State["settings"];
type Course = State["courses"][number];
type Vehicle = Settings["vehicle"];
type FuelType = Settings["fuelType"];
type Tab = "radar" | "historique" | "reglages";

const FUEL_LABELS: Record<FuelType, string> = {
  gazole: "Gazole",
  e10: "E10",
  sp95: "SP95",
  sp98: "SP98",
  e85: "E85",
};

const VEHICLES: Record<Vehicle, { label: string; costKm: number; hint: string }> = {
  velo: { label: "Vélo", costKm: 0.05, hint: "usure, pneus, freins" },
  velo_elec: { label: "Vélo élec", costKm: 0.08, hint: "élec + usure + batterie" },
  scooter: { label: "Scooter", costKm: 0.18, hint: "essence + entretien" },
  voiture: { label: "Voiture", costKm: 0.35, hint: "carburant + usure complète" },
};

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eur2 = (v: number) => eur.format(v);
const numFr = (v: number, digits = 1) =>
  v.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

function parseFr(s: string): number {
  const v = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
}
function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function dateFr(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/* ---------- Petits composants ---------- */

function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="font-condensed text-2xl font-semibold tracking-wide text-[var(--text)] uppercase">
        {children}
      </h2>
      {right}
    </div>
  );
}

function SliderField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  unit: string;
  digits?: number;
}) {
  const { label, value, onChange, min, max, step, unit } = props;
  const digits = props.digits ?? (step < 1 ? 1 : 0);
  return (
    <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`slider-${label}`} className="text-sm font-medium text-[var(--text)]">
          {label}
        </label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Diminuer ${label}`}
            className="h-9 w-9 rounded-lg bg-[var(--surface2)] text-lg font-bold text-[var(--text)]"
            onClick={() => onChange(clamp(Math.round((value - step) * 100) / 100, min, max))}
          >
            −
          </button>
          <span className="min-w-20 text-center text-base font-bold text-[var(--text)]">
            {numFr(value, digits)} {unit}
          </span>
          <button
            type="button"
            aria-label={`Augmenter ${label}`}
            className="h-9 w-9 rounded-lg bg-[var(--surface2)] text-lg font-bold text-[var(--text)]"
            onClick={() => onChange(clamp(Math.round((value + step) * 100) / 100, min, max))}
          >
            +
          </button>
        </div>
      </div>
      <input
        id={`slider-${label}`}
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

function NumberField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  fieldProps?: Record<string, unknown>;
  hint?: string;
}) {
  const id = `field-${props.label.replace(/\W+/g, "-")}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-[var(--text)]">
        {props.label}
        {props.unit ? <span className="text-[var(--dim)]"> ({props.unit})</span> : null}
      </label>
      <input
        id={id}
        aria-label={props.label}
        inputMode="decimal"
        {...props.fieldProps}
        type="text"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)]"
      />
      {props.hint ? <p className="mt-1 text-xs text-[var(--dim)]">{props.hint}</p> : null}
    </div>
  );
}

function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-[var(--text)]">{props.label}</span>
      <div className="flex flex-wrap gap-1 rounded-[var(--radius)] bg-[var(--surface2)] p-1" role="group" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={props.value === o.value}
            onClick={() => props.onChange(o.value)}
            className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold whitespace-nowrap ${
              props.value === o.value
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "text-[var(--dim)]"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Calcul du radar ---------- */

interface EstimateInput {
  approcheKm: number;
  livraisonKm: number;
  dureeMin: number;
  attenteRestoMin: number;
  attenteEntreMin: number;
  multiplicateur: number;
  prime: number;
  pourboire: number;
  prixPropose: string;
  zone: "province" | "paris";
  vehicle: Vehicle;
  coutKm: number;
  fuelType: FuelType;
  consoL100: number;
  usureKm: number;
}

function computeEstimate(input: EstimateInput, s: Settings, calibrationFactor: number | null) {
  const distanceKm = input.approcheKm + input.livraisonKm;
  const perKm = input.zone === "paris" ? s.perKmParis : s.perKmProvince;
  const base = s.pickupFee + s.dropoffFee;
  const partKm = perKm * distanceKm;
  const avantPlancher = base + partKm;
  const apresPlancher = Math.max(s.minCourse, avantPlancher);
  const plancherApplique = apresPlancher > avantPlancher;
  const estimationGrille = apresPlancher * input.multiplicateur + input.prime;
  const calibree =
    s.calibrationEnabled && calibrationFactor !== null
      ? estimationGrille * calibrationFactor
      : estimationGrille;
  const propose = input.prixPropose.trim() === "" ? null : parseFr(input.prixPropose);
  const prixRetenu = propose ?? calibree;
  const fraisUber = (prixRetenu * s.uberFeePct) / 100;
  const cotis = ((prixRetenu + input.pourboire) * s.cotisPct) / 100;
  const coutVehicule = input.coutKm * distanceKm;
  const net = prixRetenu + input.pourboire - fraisUber - cotis - coutVehicule;
  const actifMin = input.dureeMin + input.attenteRestoMin;
  const cycleMin = actifMin + input.attenteEntreMin;
  const netParHeureCourse = actifMin > 0 ? net / (actifMin / 60) : null;
  const netParHeureReel = cycleMin > 0 ? net / (cycleMin / 60) : null;
  const brutParHeureReel = cycleMin > 0 ? (prixRetenu + input.pourboire) / (cycleMin / 60) : null;
  // Prix Uber minimum pour atteindre la cible nette sur ce cycle
  const coef = 1 - s.uberFeePct / 100 - s.cotisPct / 100;
  const cibleNet = s.cibleHNet * (cycleMin / 60);
  const prixMinimumCible =
    coef > 0
      ? (cibleNet - input.pourboire * (1 - s.cotisPct / 100) + coutVehicule) / coef
      : null;
  const verdict: "go" | "limite" | "refuse" =
    netParHeureReel === null || net <= 0
      ? "refuse"
      : netParHeureReel >= s.cibleHNet
        ? "go"
        : netParHeureReel >= s.cibleHNet * 0.75
          ? "limite"
          : "refuse";
  return {
    distanceKm,
    perKm,
    base,
    partKm,
    plancherApplique,
    estimationGrille,
    calibree,
    propose,
    prixRetenu,
    fraisUber,
    cotis,
    coutVehicule,
    net,
    actifMin,
    cycleMin,
    netParHeureCourse,
    netParHeureReel,
    brutParHeureReel,
    prixMinimumCible,
    verdict,
  };
}

/* ---------- Barre de distance unique ----------
   Au début, une seule distance : l'estimation générale. La répartition
   approche restaurant / livraison client se fait automatiquement dans la
   barre. Ensuite, quand on renseigne les vraies distances, l'autre tronçon
   et le total se recalculent tout seuls, et le verdict suit. */

function DistanceBar(props: {
  approcheKm: number;
  livraisonKm: number;
  onChange: (approcheKm: number, livraisonKm: number) => void;
}) {
  // Phase 1 "estimation" : une seule distance, la générale, répartition
  // automatique dans la barre. Phase 2 "reelles" : on renseigne les vraies
  // distances et l'autre tronçon se calcule tout seul depuis le total.
  const [mode, setMode] = useState<"estimation" | "reelles">("estimation");
  const [autoRatio, setAutoRatio] = useState(0.3);
  // Tronçons déjà renseignés en réel : dès que les deux sont connus, on les
  // conserve tels quels et le total devient leur somme.
  const [known, setKnown] = useState({ approche: false, livraison: false });
  const total = Math.round((props.approcheKm + props.livraisonKm) * 10) / 10;
  const round1 = (v: number) => Math.round(v * 10) / 10;

  const applySplit = (approche: number, livraison: number) => {
    const a = clamp(round1(approche), 0, 40);
    const l = clamp(round1(livraison), 0, 40);
    if (a + l > 0) setAutoRatio(a / (a + l));
    props.onChange(a, l);
  };

  // Estimation générale : on ne règle que le total, la répartition suit toute seule.
  const setTotalEstimation = (newTotal: number) => {
    const t = clamp(round1(newTotal), 0, 40);
    const approche = clamp(round1(t * autoRatio), 0, t);
    props.onChange(approche, round1(t - approche));
  };
  // Distances réelles : le total bouge, l'approche connue reste, la livraison absorbe.
  const setTotalReelles = (newTotal: number) => {
    const t = clamp(round1(newTotal), 0, 40);
    const approche = clamp(props.approcheKm, 0, t);
    applySplit(approche, round1(t - approche));
  };
  // On renseigne un tronçon réel : tant que l'autre n'est pas connu, il se
  // calcule depuis le total estimé. Dès que les deux sont renseignés, on les
  // conserve et le total se recalcule comme leur somme.
  const setApprocheReelle = (value: number) => {
    const a = clamp(round1(value), 0, 40);
    setKnown((k) => ({ ...k, approche: true }));
    if (known.livraison) {
      applySplit(a, props.livraisonKm);
    } else {
      applySplit(a, a <= total ? round1(total - a) : props.livraisonKm);
    }
  };
  const setLivraisonReelle = (value: number) => {
    const l = clamp(round1(value), 0, 40);
    setKnown((k) => ({ ...k, livraison: true }));
    if (known.approche) {
      applySplit(props.approcheKm, l);
    } else {
      applySplit(l <= total ? round1(total - l) : props.approcheKm, l);
    }
  };

  const switchMode = (next: "estimation" | "reelles") => {
    if (next === "estimation") {
      // Repartir en estimation générale : même total, répartition automatique.
      const approche = clamp(round1(total * autoRatio), 0, total);
      props.onChange(approche, round1(total - approche));
    }
    setKnown({ approche: false, livraison: false });
    setMode(next);
  };

  const approchePct = total > 0 ? (props.approcheKm / total) * 100 : autoRatio * 100;
  const estimation = mode === "estimation";

  const stepper = (label: string, value: number, onStep: (v: number) => void) => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Diminuer ${label}`}
        className="h-9 w-9 rounded-lg bg-[var(--surface2)] text-lg font-bold text-[var(--text)]"
        onClick={() => onStep(value - 0.1)}
      >
        −
      </button>
      <span className="min-w-16 text-center text-sm font-bold text-[var(--text)]">
        {numFr(value)} km
      </span>
      <button
        type="button"
        aria-label={`Augmenter ${label}`}
        className="h-9 w-9 rounded-lg bg-[var(--surface2)] text-lg font-bold text-[var(--text)]"
        onClick={() => onStep(value + 0.1)}
      >
        +
      </button>
    </div>
  );

  return (
    <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="distance-totale" className="text-sm font-medium text-[var(--text)]">
          {estimation ? "Distance totale (estimation générale)" : "Distance totale"}
        </label>
        {stepper("la distance totale", total, estimation ? setTotalEstimation : setTotalReelles)}
      </div>
      <input
        id="distance-totale"
        aria-label="Distance totale de la course"
        type="range"
        min={0}
        max={30}
        step={0.1}
        value={total}
        onChange={(e) =>
          estimation ? setTotalEstimation(Number(e.target.value)) : setTotalReelles(Number(e.target.value))
        }
        className="w-full"
      />

      {/* La barre unique, en deux tronçons */}
      <div
        aria-hidden="true"
        className="mt-1 flex h-7 w-full overflow-hidden rounded-lg border border-[var(--border)]"
      >
        <div
          className="flex items-center justify-center bg-[var(--accent)] text-xs font-bold whitespace-nowrap text-[var(--on-accent)] transition-[width] duration-150"
          style={{ width: `${approchePct}%`, minWidth: props.approcheKm > 0 ? "4rem" : 0 }}
        >
          {props.approcheKm > 0 ? `${estimation ? "≈ " : ""}Resto ${numFr(props.approcheKm)}` : ""}
        </div>
        <div className="flex flex-1 items-center justify-center bg-[var(--surface2)] text-xs font-bold whitespace-nowrap text-[var(--text)]">
          {props.livraisonKm > 0
            ? `${estimation ? "≈ " : ""}Client ${numFr(props.livraisonKm)} km`
            : ""}
        </div>
      </div>
      <p className="mt-1.5 text-xs text-[var(--dim)]">
        {estimation
          ? `Une seule distance au départ : la répartition se fait automatiquement (≈ ${Math.round(autoRatio * 100)} % approche restaurant / ${Math.round((1 - autoRatio) * 100)} % livraison client), soit ≈ ${numFr(props.approcheKm)} km + ≈ ${numFr(props.livraisonKm)} km.`
          : `Distances réelles : approche ${numFr(props.approcheKm)} km + livraison ${numFr(props.livraisonKm)} km = ${numFr(total)} km. Le verdict se recalcule avec ces distances.`}
      </p>

      <div className="mt-2 flex gap-1 rounded-[var(--radius)] bg-[var(--surface2)] p-1" role="group" aria-label="Phase de la distance">
        <button
          type="button"
          aria-pressed={estimation}
          onClick={() => switchMode("estimation")}
          className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${
            estimation ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"
          }`}
        >
          1 · Estimation générale
        </button>
        <button
          type="button"
          aria-pressed={!estimation}
          onClick={() => switchMode("reelles")}
          className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${
            !estimation ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"
          }`}
        >
          2 · Distances réelles
        </button>
      </div>

      {!estimation && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[var(--text)]">
              Approche restaurant{" "}
              <span className="text-xs font-normal text-[var(--dim)]">
                {known.approche ? "(réelle)" : "(calculée automatiquement)"}
              </span>
            </span>
            {stepper("l'approche restaurant réelle", props.approcheKm, setApprocheReelle)}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[var(--text)]">
              Livraison client{" "}
              <span className="text-xs font-normal text-[var(--dim)]">
                {known.livraison ? "(réelle)" : "(calculée automatiquement)"}
              </span>
            </span>
            {stepper("la livraison client réelle", props.livraisonKm, setLivraisonReelle)}
          </div>
          <p className="text-xs text-[var(--dim)]">
            {known.approche && known.livraison
              ? `Les deux distances réelles sont renseignées : le total est leur somme (${numFr(total)} km) et le verdict se calcule dessus.`
              : "Renseigne un premier tronçon réel, l'autre se calcule tout seul depuis le total estimé. Quand tu renseignes le second, les deux sont conservés et le total devient leur somme."}{" "}
            La répartition apprise ici servira d'estimation automatique pour la prochaine course.
          </p>
        </div>
      )}
    </div>
  );
}

/* ---------- Onglet Radar ---------- */

const VERDICT_STYLE = {
  go: { label: "GO", bg: "var(--green-bg)", color: "var(--accent-dark)", ring: "#06c167" },
  limite: { label: "LIMITE", bg: "var(--amber-bg)", color: "var(--amber)", ring: "#ffb020" },
  refuse: { label: "REFUSE", bg: "var(--red-bg)", color: "var(--red)", ring: "#ff4d3d" },
} as const;

function RadarTab(props: {
  settings: Settings;
  stats: State["stats"];
  fuel: State["fuel"];
  fuelStatus: State["fuelStatus"];
  fuelMutation: { isPending: boolean; error: unknown; mutate: () => void };
  input: EstimateInput;
  setInput: (i: EstimateInput) => void;
  onLogThis: (prefill: Partial<CourseForm>) => void;
}) {
  const { settings: s, stats, fuel, input, setInput } = props;
  const fuelPrice = fuel?.prices[input.fuelType] ?? null;
  const carCoutKm =
    fuelPrice !== null
      ? Math.round(((input.consoL100 / 100) * fuelPrice.median + input.usureKm) * 1000) / 1000
      : null;

  // Voiture : le coût au km suit automatiquement le prix du carburant à Douai.
  useEffect(() => {
    if (input.vehicle === "voiture" && carCoutKm !== null && Math.abs(input.coutKm - carCoutKm) > 0.0005) {
      setInput({ ...input, coutKm: carCoutKm });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.vehicle, carCoutKm]);
  const est = useMemo(
    () => computeEstimate(input, s, stats.calibrationFactor),
    [input, s, stats.calibrationFactor],
  );
  const v = VERDICT_STYLE[est.verdict];
  const [cibleSession, setCibleSession] = useState("50");

  const set = (patch: Partial<EstimateInput>) => setInput({ ...input, ...patch });

  const useHistory = stats.count >= 3 && stats.avgNet !== null && stats.avgNet > 0 && stats.avgCycleMin;
  const sessionNetParCourse = useHistory ? (stats.avgNet as number) : est.net;
  const sessionCycle = useHistory ? (stats.avgCycleMin as number) : est.cycleMin;
  const cible = parseFr(cibleSession);
  const coursesNeeded =
    sessionNetParCourse > 0 && cible > 0 ? Math.ceil(cible / sessionNetParCourse) : null;
  const sessionHours =
    coursesNeeded !== null ? (coursesNeeded * sessionCycle) / 60 : null;

  const breakdown: { label: string; value: number; strong?: boolean }[] = [
    {
      label: `Base prise en charge + remise (${eur2(s.pickupFee)} + ${eur2(s.dropoffFee)})`,
      value: est.base,
    },
    {
      label: `Distance ${numFr(est.distanceKm)} km × ${eur2(est.perKm)}/km (${input.zone === "paris" ? "Paris" : "province"})`,
      value: est.partKm,
    },
  ];
  if (est.plancherApplique) {
    breakdown.push({ label: `Plancher minimum ${eur2(s.minCourse)} appliqué`, value: s.minCourse - (est.base + est.partKm) });
  }
  if (input.multiplicateur !== 1) {
    breakdown.push({
      label: `Multiplicateur ×${numFr(input.multiplicateur, 2)}`,
      value: Math.max(s.minCourse, est.base + est.partKm) * (input.multiplicateur - 1),
    });
  }
  if (input.prime > 0) breakdown.push({ label: "Prime / boost fixe", value: input.prime });
  breakdown.push({ label: "Estimation grille Uber", value: est.estimationGrille, strong: true });
  if (s.calibrationEnabled && stats.calibrationFactor !== null) {
    breakdown.push({
      label: `Calibration sur tes courses (×${numFr(stats.calibrationFactor, 2)})`,
      value: est.calibree - est.estimationGrille,
    });
  }
  if (est.propose !== null) {
    breakdown.push({
      label: `Prix proposé par Uber (écart ${est.propose - est.calibree >= 0 ? "+" : ""}${eur2(est.propose - est.calibree)} vs estimation)`,
      value: est.propose,
      strong: true,
    });
  }
  if (input.pourboire > 0) breakdown.push({ label: "Pourboire attendu", value: input.pourboire });
  breakdown.push({ label: `Frais de service Uber ${numFr(s.uberFeePct)} % (hors pourboire)`, value: -est.fraisUber });
  breakdown.push({ label: `Cotisations ${numFr(s.cotisPct)} % du CA`, value: -est.cotis });
  breakdown.push({
    label: `Véhicule ${numFr(est.distanceKm)} km × ${eur2(input.coutKm)}/km`,
    value: -est.coutVehicule,
  });
  breakdown.push({ label: "Net dans ta poche", value: est.net, strong: true });

  return (
    <div className="space-y-5">
      {/* Verdict */}
      <section
        aria-label="Verdict du radar"
        className="relative overflow-hidden rounded-3xl p-5"
        style={{ background: v.bg }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          className="pointer-events-none absolute -top-16 -right-16 h-64 w-64 opacity-25"
        >
          {[90, 65, 40].map((r) => (
            <circle key={r} cx="100" cy="100" r={r} fill="none" stroke={v.ring} strokeWidth="1.5" />
          ))}
          <g className="radar-sweep" style={{ transformOrigin: "100px 100px" }}>
            <path d="M100 100 L100 10 A90 90 0 0 1 163 37 Z" fill={v.ring} opacity="0.35" />
            <line x1="100" y1="100" x2="100" y2="10" stroke={v.ring} strokeWidth="2" />
          </g>
          <circle cx="100" cy="100" r="4" fill={v.ring} />
        </svg>
        <div className="relative">
          <p className="text-sm font-semibold tracking-wide text-[var(--dim)] uppercase">
            {est.propose !== null ? "Course proposée" : "Course estimée"} · {numFr(est.distanceKm)} km ·{" "}
            {Math.round(est.cycleMin)} min de cycle
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-4">
            <span
              className="font-condensed text-7xl leading-none font-bold tracking-wide"
              style={{ color: v.color }}
            >
              {v.label}
            </span>
            <span className="font-condensed text-5xl leading-none font-semibold text-[var(--text)]">
              {est.netParHeureReel !== null ? `${eur2(est.netParHeureReel)}/h` : "—"}
            </span>
          </div>
          <p className="mt-2 text-base text-[var(--text)]">
            Net réel, attente entre courses incluse.{" "}
            <strong>{eur2(est.net)} net</strong> pour cette course
            {est.netParHeureCourse !== null
              ? `, soit ${eur2(est.netParHeureCourse)}/h pendant la course`
              : ""}
            .
          </p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Ta cible : {eur2(s.cibleHNet)}/h net.
            {est.prixMinimumCible !== null && est.prixRetenu < est.prixMinimumCible
              ? ` Il faudrait au moins ${eur2(est.prixMinimumCible)} proposés pour l'atteindre sur ce trajet.`
              : " Cette course l'atteint."}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[var(--surface)]/70 p-2">
              <p className="text-xs text-[var(--dim)]">Prix {est.propose !== null ? "proposé" : "estimé"}</p>
              <p className="text-lg font-bold text-[var(--text)]">{eur2(est.prixRetenu)}</p>
            </div>
            <div className="rounded-xl bg-[var(--surface)]/70 p-2">
              <p className="text-xs text-[var(--dim)]">Net / course</p>
              <p className="text-lg font-bold text-[var(--text)]">{eur2(est.net)}</p>
            </div>
            <div className="rounded-xl bg-[var(--surface)]/70 p-2">
              <p className="text-xs text-[var(--dim)]">Brut réel / h</p>
              <p className="text-lg font-bold text-[var(--text)]">
                {est.brutParHeureReel !== null ? eur2(est.brutParHeureReel) : "—"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Saisie rapide */}
      <section aria-label="Paramètres de la course">
        <SectionTitle>La course</SectionTitle>
        <div className="space-y-2">
          <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
            <NumberField
              label="Prix proposé par Uber (si tu l'as sous les yeux)"
              unit="€, hors pourboire"
              value={input.prixPropose}
              onChange={(val) => set({ prixPropose: val })}
              hint="Laisse vide pour juger l'estimation de la grille. Rempli, le verdict juge l'offre réelle."
            />
          </div>
          <DistanceBar
            approcheKm={input.approcheKm}
            livraisonKm={input.livraisonKm}
            onChange={(approcheKm, livraisonKm) => set({ approcheKm, livraisonKm })}
          />
          <SliderField label="Temps de trajet" value={input.dureeMin} onChange={(val) => set({ dureeMin: val })} min={1} max={90} step={1} unit="min" />
          <SliderField label="Attente au restaurant" value={input.attenteRestoMin} onChange={(val) => set({ attenteRestoMin: val })} min={0} max={45} step={1} unit="min" />
          <SliderField label="Attente avant la course suivante" value={input.attenteEntreMin} onChange={(val) => set({ attenteEntreMin: val })} min={0} max={60} step={1} unit="min" />
          <SliderField label="Multiplicateur (boost)" value={input.multiplicateur} onChange={(val) => set({ multiplicateur: val })} min={1} max={2.5} step={0.05} unit="×" digits={2} />
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
              <NumberField label="Prime fixe" unit="€" value={String(input.prime).replace(".", ",")} onChange={(val) => set({ prime: clamp(parseFr(val), 0, 100) })} />
            </div>
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
              <NumberField label="Pourboire attendu" unit="€" value={String(input.pourboire).replace(".", ",")} onChange={(val) => set({ pourboire: clamp(parseFr(val), 0, 100) })} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Segmented
              label="Zone"
              value={input.zone}
              options={[
                { value: "province", label: `Province · ${eur2(s.perKmProvince)}/km` },
                { value: "paris", label: `Paris · ${eur2(s.perKmParis)}/km` },
              ]}
              onChange={(zone) => set({ zone })}
            />
            <Segmented
              label="Véhicule"
              value={input.vehicle}
              options={(Object.keys(VEHICLES) as Vehicle[]).map((key) => ({
                value: key,
                label: VEHICLES[key].label,
              }))}
              onChange={(vehicle) =>
                set({
                  vehicle,
                  coutKm:
                    vehicle === "voiture" && carCoutKm !== null
                      ? carCoutKm
                      : vehicle === s.vehicle
                        ? s.vehicleCostKm
                        : VEHICLES[vehicle].costKm,
                })
              }
            />
          </div>
          {input.vehicle === "voiture" && (
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--text)]">
                    Carburant à Douai (stations à moins de {fuel?.radiusKm ?? 8} km)
                  </p>
                  {fuelPrice !== null ? (
                    <p className="mt-1 text-base text-[var(--text)]">
                      <strong>
                        {FUEL_LABELS[input.fuelType]} : {numFr(fuelPrice.median, 3)} €/L
                      </strong>{" "}
                      en médiane
                      <span className="text-[var(--dim)]">
                        {" "}
                        (de {numFr(fuelPrice.min, 3)} à {numFr(fuelPrice.max, 3)} €,{" "}
                        {fuelPrice.count} stations)
                      </span>
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-[var(--dim)]">
                      Prix pas encore récupérés : le coût voiture reste sur l'hypothèse manuelle
                      ci-dessous.
                    </p>
                  )}
                  <RefreshStatusLine
                    status={props.fuelStatus}
                    mutation={props.fuelMutation}
                    locale="fr-FR"
                    text={{
                      refreshing: "Mise à jour des prix du carburant…",
                      updated: "Prix du carburant mis à jour {time}.",
                      lastUpdated: "Dernière mise à jour des prix : {time}.",
                      failed: "La mise à jour des prix du carburant a échoué ; dernier relevé conservé.",
                      slow: "La mise à jour des prix prend du temps…",
                    }}
                    className="mt-1 text-xs text-[var(--dim)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={props.fuelMutation.isPending}
                  onClick={() => props.fuelMutation.mutate()}
                  className="min-h-11 shrink-0 rounded-xl bg-[var(--surface2)] px-3 text-sm font-bold text-[var(--text)] disabled:opacity-50"
                >
                  {props.fuelMutation.isPending ? "…" : "Mettre à jour"}
                </button>
              </div>
              <div className="mt-3">
                <Segmented
                  label="Carburant"
                  value={input.fuelType}
                  options={(Object.keys(FUEL_LABELS) as FuelType[]).map((key) => ({
                    value: key,
                    label: FUEL_LABELS[key],
                  }))}
                  onChange={(fuelType) => set({ fuelType })}
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <NumberField
                  label="Consommation"
                  unit="L/100 km"
                  value={String(input.consoL100).replace(".", ",")}
                  onChange={(val) => set({ consoL100: clamp(parseFr(val), 1, 30) })}
                />
                <NumberField
                  label="Usure + entretien"
                  unit="€/km"
                  value={String(input.usureKm).replace(".", ",")}
                  onChange={(val) => set({ usureKm: clamp(parseFr(val), 0, 2) })}
                />
              </div>
              {fuelPrice !== null && carCoutKm !== null && (
                <p className="mt-2 text-sm text-[var(--dim)]">
                  Carburant : {numFr(input.consoL100)} L/100 × {numFr(fuelPrice.median, 3)} € ={" "}
                  {eur2((input.consoL100 / 100) * fuelPrice.median)}/km, + usure {eur2(input.usureKm)}
                  /km = <strong className="text-[var(--text)]">{eur2(carCoutKm)}/km</strong>,
                  appliqué automatiquement ci-dessous. Source : flux officiel des prix à la pompe
                  (data.economie.gouv.fr), rafraîchi à l'ouverture si le relevé a plus de 12 h.
                </p>
              )}
            </div>
          )}
          <div className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
            <NumberField
              label="Coût véhicule"
              unit="€/km tout compris"
              value={String(input.coutKm).replace(".", ",")}
              onChange={(val) => set({ coutKm: clamp(parseFr(val), 0, 3) })}
              hint={
                input.vehicle === "voiture" && fuelPrice !== null
                  ? "Calculé depuis le prix du carburant à Douai ci-dessus ; tu peux le corriger à la main, il se recalculera au prochain relevé."
                  : `Hypothèse ${VEHICLES[input.vehicle].label.toLowerCase()} : ${VEHICLES[input.vehicle].hint}. Ajuste-la à ton vrai coût.`
              }
            />
          </div>
        </div>
      </section>

      {/* Détail */}
      <section aria-label="Détail du calcul" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Détail du calcul</SectionTitle>
        <ul className="space-y-1.5">
          {breakdown.map((line, i) => (
            <li
              key={i}
              className={`flex items-baseline justify-between gap-3 text-sm ${
                line.strong ? "border-t border-[var(--border)] pt-2 font-bold text-[var(--text)]" : "text-[var(--dim)]"
              }`}
            >
              <span>{line.label}</span>
              <span className={line.value < 0 ? "text-[var(--red)]" : ""}>
                {line.value < 0 ? "−" : ""}
                {eur2(Math.abs(line.value))}
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="mt-4 min-h-12 w-full rounded-xl bg-[var(--accent)] text-base font-bold text-[var(--on-accent)]"
          onClick={() =>
            props.onLogThis({
              date: todayLocal(),
              prixPropose: input.prixPropose,
              prixRecu: String(Math.round(est.prixRetenu * 100) / 100).replace(".", ","),
              distanceKm: String(Math.round(est.distanceKm * 10) / 10).replace(".", ","),
              dureeMin: String(input.dureeMin),
              attenteRestoMin: String(input.attenteRestoMin),
              attenteEntreMin: String(input.attenteEntreMin),
              pourboire: String(input.pourboire).replace(".", ","),
              prime: String(input.prime).replace(".", ","),
              multiplicateur: String(input.multiplicateur).replace(".", ","),
              vehicule: input.vehicle,
              coutKm: String(input.coutKm).replace(".", ","),
              note: "",
            })
          }
        >
          Enregistrer cette course dans l'historique
        </button>
        <p className="mt-2 text-center text-xs text-[var(--dim)]">
          Tu pourras corriger le montant réellement reçu avant de valider.
        </p>
      </section>

      {/* Objectif session */}
      <section aria-label="Objectif de session" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Objectif de session</SectionTitle>
        <NumberField
          label="Je veux rentrer avec"
          unit="€ net"
          value={cibleSession}
          onChange={setCibleSession}
        />
        {coursesNeeded !== null && sessionHours !== null ? (
          <p className="mt-3 text-base text-[var(--text)]">
            Environ <strong>{coursesNeeded} courses</strong> et{" "}
            <strong>
              {Math.floor(sessionHours)} h {String(Math.round((sessionHours % 1) * 60)).padStart(2, "0")}
            </strong>{" "}
            de cycle complet
            {useHistory
              ? `, d'après ta moyenne réelle (${eur2(sessionNetParCourse)} net/course, ${Math.round(sessionCycle)} min de cycle).`
              : `, d'après la course estimée ci-dessus (${eur2(sessionNetParCourse)} net/course). Enregistre tes vraies courses pour un chiffre à toi.`}
          </p>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Avec un net par course négatif ou nul, l'objectif ne se rattrape pas en enchaînant : il faut
            des courses mieux payées, pas plus de courses.
          </p>
        )}
      </section>

      <ReferencePanel stats={stats} />
    </div>
  );
}

function ReferencePanel({ stats }: { stats: State["stats"] }) {
  const cards: { value: string; label: string }[] = [
    { value: "4,90 €", label: "prix moyen d'une course Uber Eats en France (2025)" },
    { value: "13,7 min", label: "durée moyenne d'une prestation" },
    { value: "14,1 min", label: "attente moyenne avant la course suivante" },
    { value: "≈ 10,58 €/h", label: "brut sur le cycle complet de 27,8 min, avant cotisations et frais" },
    { value: "3 €", label: "minimum garanti par course depuis juin 2025" },
    { value: "19 €/h", label: "garantie par heure d'activité depuis sept. 2026, hors attente et pourboires" },
  ];
  return (
    <section aria-label="Prix moyen actuel de référence" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
      <SectionTitle>Prix moyen actuel</SectionTitle>
      {stats.count > 0 && stats.avgRecu !== null ? (
        <p className="mb-3 text-base text-[var(--text)]">
          <strong>Ton prix moyen à toi : {eur2(stats.avgRecu)}</strong> sur {stats.count} course
          {stats.count > 1 ? "s" : ""} enregistrée{stats.count > 1 ? "s" : ""}
          {stats.netParHeureReel !== null
            ? `, soit ${eur2(stats.netParHeureReel)}/h net réel`
            : ""}
          . Repères nationaux ci-dessous.
        </p>
      ) : (
        <p className="mb-3 text-sm text-[var(--dim)]">
          Repères nationaux officiels. Dès que tu enregistres tes courses, ton prix moyen réel à Douai
          s'affichera ici à la place.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl bg-[var(--surface2)] p-3">
            <p className="font-condensed text-3xl font-semibold text-[var(--text)]">{c.value}</p>
            <p className="text-xs text-[var(--dim)]">{c.label}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-[var(--dim)]">
        Uber ne publie pas les offres en direct : le « prix actuel » du radar combine la grille officielle
        en vigueur, ces indicateurs 2025 publiés en 2026, et tes courses enregistrées. Le tarif de
        20,50 €/h souvent cité par Uber ne compte que le temps en course, sans l'attente entre deux
        livraisons.
      </p>
      <SourcesList />
    </section>
  );
}

function SourcesList() {
  const sources: { label: string; url: string }[] = [
    {
      label: "Uber France — grille livreur : 2 € + 0,85 €/km + 1 €, frais de service 5 %",
      url: "https://www.uber.com/fr/en/deliver/basics/earnings/tracking-your-earnings/",
    },
    {
      label: "Uber — revenu minimal de 3 € par course",
      url: "https://www.uber.com/fr/fr/newsroom/une-enveloppe-de-2-millions-deuros-pour-renforcer-les-conditions-dactivite-des-livreurs/",
    },
    {
      label: "Uber Eats France — indicateurs d'activité 2025 (4,90 €, 13,7 min, 14,1 min d'attente)",
      url: "https://www.uber.com/fr/fr/blog/indicateurs-dactivite-des-plateformes-mentionnes-a-larticle-l-1326-3-du-code-des-transports-pour-lannee-2025/",
    },
    {
      label: "Garantie 19 €/h d'activité depuis le 1er septembre 2026",
      url: "https://www.legalplace.fr/guides/deliveroo-ou-uber-eats/",
    },
    {
      label: "Uber — nouvelle tarification : approche, attente restaurant et demande comptent",
      url: "https://help.uber.com/fr-FR/driving-and-delivering/article/new-pricing-system-and-minimal-earnings-qa?nodeId=8dc6c5ff-f2df-4c7e-a99d-f4bdbbc4baa6",
    },
    {
      label: "Prix du carburant — flux officiel des prix à la pompe (stations autour de Douai)",
      url: "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records",
    },
  ];
  return (
    <ul className="mt-3 space-y-1.5">
      {sources.map((src) => (
        <li key={src.url}>
          <a
            href={src.url}
            target="_blank"
            rel="noreferrer"
            className="inline-block py-1 text-sm font-medium text-[var(--accent-dark)] underline underline-offset-2"
          >
            {src.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Historique ---------- */

interface CourseForm {
  date: string;
  prixPropose: string;
  prixRecu: string;
  distanceKm: string;
  dureeMin: string;
  attenteRestoMin: string;
  attenteEntreMin: string;
  pourboire: string;
  prime: string;
  multiplicateur: string;
  vehicule: Vehicle;
  coutKm: string;
  note: string;
}

const EMPTY_FORM: CourseForm = {
  date: todayLocal(),
  prixPropose: "",
  prixRecu: "",
  distanceKm: "",
  dureeMin: "",
  attenteRestoMin: "5",
  attenteEntreMin: "14",
  pourboire: "0",
  prime: "0",
  multiplicateur: "1",
  vehicule: "velo_elec",
  coutKm: "0,08",
  note: "",
};

function formFromCourse(c: Course): CourseForm {
  const s = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));
  return {
    date: c.date,
    prixPropose: s(c.prixPropose),
    prixRecu: s(c.prixRecu),
    distanceKm: s(c.distanceKm),
    dureeMin: s(c.dureeMin),
    attenteRestoMin: s(c.attenteRestoMin),
    attenteEntreMin: s(c.attenteEntreMin),
    pourboire: s(c.pourboire),
    prime: s(c.prime),
    multiplicateur: s(c.multiplicateur),
    vehicule: c.vehicule,
    coutKm: s(c.coutKm),
    note: c.note,
  };
}

function HistoriqueTab(props: {
  settings: Settings;
  courses: Course[];
  stats: State["stats"];
  form: CourseForm;
  setForm: (f: CourseForm) => void;
  editingId: number | null;
  setEditingId: (id: number | null) => void;
  notice: string;
  setNotice: (n: string) => void;
}) {
  const { settings: s, courses, stats, form, setForm, editingId, setEditingId } = props;
  const queryClient = useQueryClient();
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        date: form.date,
        prixPropose: form.prixPropose.trim() === "" ? null : parseFr(form.prixPropose),
        prixRecu: parseFr(form.prixRecu),
        distanceKm: parseFr(form.distanceKm),
        dureeMin: parseFr(form.dureeMin),
        attenteRestoMin: parseFr(form.attenteRestoMin),
        attenteEntreMin: parseFr(form.attenteEntreMin),
        pourboire: parseFr(form.pourboire),
        prime: parseFr(form.prime),
        multiplicateur: parseFr(form.multiplicateur) || 1,
        vehicule: form.vehicule,
        coutKm: parseFr(form.coutKm),
        note: form.note.trim(),
      };
      return editingId !== null
        ? await api.updateCourse({ id: editingId, ...payload })
        : await api.addCourse(payload);
    },
    onSuccess: () => {
      props.setNotice(editingId !== null ? "Course modifiée." : "Course enregistrée. Le radar apprend tes prix réels.");
      setEditingId(null);
      setForm({ ...EMPTY_FORM, date: todayLocal(), vehicule: s.vehicle, coutKm: String(s.vehicleCostKm).replace(".", ",") });
      invalidate();
    },
    onError: (e) => props.setNotice(`Enregistrement impossible : ${e.message}`),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteCourse({ id }),
    onSuccess: () => {
      setConfirmDeleteId(null);
      props.setNotice("Course supprimée.");
      invalidate();
    },
    onError: (e) => props.setNotice(`Suppression impossible : ${e.message}`),
  });

  const toggleCalibration = useMutation({
    mutationFn: (enabled: boolean) => api.saveSettings({ ...s, calibrationEnabled: enabled }),
    onSuccess: invalidate,
    onError: (e) => props.setNotice(`Réglage impossible : ${e.message}`),
  });

  const set = (patch: Partial<CourseForm>) => setForm({ ...form, ...patch });

  const submit = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) {
      props.setNotice("Choisis une date valide pour la course.");
      return;
    }
    if (form.prixRecu.trim() === "") {
      props.setNotice("Indique le montant Uber réellement reçu (hors pourboire).");
      return;
    }
    if (form.distanceKm.trim() === "" || form.dureeMin.trim() === "") {
      props.setNotice("Indique la distance totale et le temps de trajet : sans eux, pas de rentabilité réelle.");
      return;
    }
    save.mutate();
  };

  const maxDayNet = Math.max(0, ...stats.parJour.map((d) => d.net));
  const minDayNet = Math.min(0, ...stats.parJour.map((d) => d.net));

  return (
    <div className="space-y-5">
      <section aria-label="Tes chiffres réels" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Tes chiffres réels</SectionTitle>
        {stats.count === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            Aucune course enregistrée pour l'instant. Ajoute ta première course ci-dessous — prix reçu,
            distance, temps — et le radar calculera ton prix moyen réel à Douai, ton net par heure avec
            l'attente, et corrigera ses estimations sur tes chiffres plutôt que sur la moyenne nationale
            de 4,90 €.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-[var(--surface2)] p-3">
                <p className="font-condensed text-3xl font-semibold text-[var(--text)]">
                  {stats.avgRecu !== null ? eur2(stats.avgRecu) : "—"}
                </p>
                <p className="text-xs text-[var(--dim)]">ton prix moyen / course (réf. nationale 4,90 €)</p>
              </div>
              <div className="rounded-xl bg-[var(--surface2)] p-3">
                <p className="font-condensed text-3xl font-semibold text-[var(--text)]">
                  {stats.netParHeureReel !== null ? `${eur2(stats.netParHeureReel)}/h` : "—"}
                </p>
                <p className="text-xs text-[var(--dim)]">net réel / h, attente incluse</p>
              </div>
              <div className="rounded-xl bg-[var(--surface2)] p-3">
                <p className="font-condensed text-3xl font-semibold text-[var(--text)]">{eur2(stats.totalNet)}</p>
                <p className="text-xs text-[var(--dim)]">net cumulé sur {stats.count} course{stats.count > 1 ? "s" : ""}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface2)] p-3">
                <p className="font-condensed text-3xl font-semibold text-[var(--text)]">
                  {stats.avgCycleMin !== null ? `${Math.round(stats.avgCycleMin)} min` : "—"}
                </p>
                <p className="text-xs text-[var(--dim)]">cycle moyen complet par course</p>
              </div>
            </div>
            {stats.calibrationFactor !== null && (
              <div className="mt-3 rounded-xl bg-[var(--surface2)] p-3">
                <p className="text-sm text-[var(--text)]">
                  Tes courses rapportent en médiane{" "}
                  <strong>×{numFr(stats.calibrationFactor, 2)}</strong> l'estimation de la grille
                  {stats.ecartMoyenPct !== null
                    ? ` (écart moyen ${stats.ecartMoyenPct >= 0 ? "+" : ""}${numFr(stats.ecartMoyenPct)} %)`
                    : ""}
                  , sur {stats.calibrationCount} course{stats.calibrationCount > 1 ? "s" : ""}.
                </p>
                <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-[var(--text)]">
                  <input
                    type="checkbox"
                    aria-label="Appliquer la calibration aux estimations"
                    checked={s.calibrationEnabled}
                    disabled={toggleCalibration.isPending}
                    onChange={(e) => toggleCalibration.mutate(e.target.checked)}
                    className="h-6 w-6 accent-[#06c167]"
                  />
                  Appliquer cette calibration aux prochaines estimations
                </label>
              </div>
            )}
            {stats.parJour.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium text-[var(--text)]">Net par jour (€)</p>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.parJour} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(d: string) => dateFr(d)}
                        tick={{ fontSize: 11, fill: "var(--dim)" }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        domain={[minDayNet, Math.max(maxDayNet, 1)]}
                        tick={{ fontSize: 11, fill: "var(--dim)" }}
                        tickFormatter={(v: number) => `${v} €`}
                      />
                      <Tooltip
                        formatter={(value: number, _name: string, item: { payload?: { courses?: number } }) => [
                          `${eur2(value)} (${item.payload?.courses ?? 0} courses)`,
                          "Net",
                        ]}
                        labelFormatter={(d: string) => dateFr(d)}
                        contentStyle={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          color: "var(--text)",
                          borderRadius: 10,
                        }}
                      />
                      <Bar dataKey="net" name="Net" radius={[4, 4, 0, 0]}>
                        {stats.parJour.map((d) => (
                          <Cell key={d.date} fill={d.net >= 0 ? "#06c167" : "#ff4d3d"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section aria-label="Ajouter une course" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>{editingId !== null ? "Modifier la course" : "Ajouter une course réelle"}</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="course-date" className="mb-1 block text-sm font-medium text-[var(--text)]">Date</label>
            <input
              id="course-date"
              aria-label="Date de la course"
              type="date"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)]"
            />
          </div>
          <NumberField label="Montant Uber reçu" unit="€ hors pourboire" value={form.prixRecu} onChange={(v) => set({ prixRecu: v })} fieldProps={{ ...FIELDS.addCourse.prixRecu }} />
          <NumberField label="Prix proposé au départ" unit="€, optionnel" value={form.prixPropose} onChange={(v) => set({ prixPropose: v })} />
          <NumberField label="Pourboire" unit="€" value={form.pourboire} onChange={(v) => set({ pourboire: v })} fieldProps={{ ...FIELDS.addCourse.pourboire }} />
          <NumberField label="Distance totale" unit="km approche + livraison" value={form.distanceKm} onChange={(v) => set({ distanceKm: v })} fieldProps={{ ...FIELDS.addCourse.distanceKm }} />
          <NumberField label="Temps de trajet" unit="min" value={form.dureeMin} onChange={(v) => set({ dureeMin: v })} fieldProps={{ ...FIELDS.addCourse.dureeMin }} />
          <NumberField label="Attente restaurant" unit="min" value={form.attenteRestoMin} onChange={(v) => set({ attenteRestoMin: v })} fieldProps={{ ...FIELDS.addCourse.attenteRestoMin }} />
          <NumberField label="Attente avant la suivante" unit="min" value={form.attenteEntreMin} onChange={(v) => set({ attenteEntreMin: v })} fieldProps={{ ...FIELDS.addCourse.attenteEntreMin }} />
          <NumberField label="Prime incluse" unit="€" value={form.prime} onChange={(v) => set({ prime: v })} fieldProps={{ ...FIELDS.addCourse.prime }} />
          <NumberField label="Multiplicateur" unit="×" value={form.multiplicateur} onChange={(v) => set({ multiplicateur: v })} fieldProps={{ ...FIELDS.addCourse.multiplicateur }} />
          <div>
            <label htmlFor="course-vehicule" className="mb-1 block text-sm font-medium text-[var(--text)]">Véhicule</label>
            <select
              id="course-vehicule"
              aria-label="Véhicule de la course"
              value={form.vehicule}
              onChange={(e) => {
                const vehicule = e.target.value as Vehicle;
                set({ vehicule, coutKm: String(VEHICLES[vehicule].costKm).replace(".", ",") });
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)]"
            >
              {(Object.keys(VEHICLES) as Vehicle[]).map((key) => (
                <option key={key} value={key}>{VEHICLES[key].label}</option>
              ))}
            </select>
          </div>
          <NumberField label="Coût véhicule" unit="€/km" value={form.coutKm} onChange={(v) => set({ coutKm: v })} fieldProps={{ ...FIELDS.addCourse.coutKm }} />
          <div className="col-span-2">
            <NumberField label="Note" unit="resto, quartier…" value={form.note} onChange={(v) => set({ note: v })} fieldProps={{ ...FIELDS.addCourse.note, inputMode: "text" }} />
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={save.isPending}
            onClick={submit}
            className="min-h-12 flex-1 rounded-xl bg-[var(--accent)] text-base font-bold text-[var(--on-accent)] disabled:opacity-50"
          >
            {save.isPending ? "Enregistrement…" : editingId !== null ? "Valider la modification" : "Enregistrer la course"}
          </button>
          {editingId !== null && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm({ ...EMPTY_FORM, date: todayLocal() });
              }}
              className="min-h-12 rounded-xl bg-[var(--surface2)] px-4 font-semibold text-[var(--text)]"
            >
              Annuler
            </button>
          )}
        </div>
      </section>

      {courses.length > 0 && (
        <section aria-label="Liste des courses">
          <SectionTitle>Historique</SectionTitle>
          <ul className="space-y-2">
            {courses.map((c) => (
              <li key={c.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[var(--text)]">
                      {eur2(c.prixRecu)}
                      {c.pourboire > 0 ? <span className="text-[var(--dim)]"> + {eur2(c.pourboire)} pourboire</span> : null}
                      <span className="ml-2 text-sm font-normal text-[var(--dim)]">{dateFr(c.date)}</span>
                    </p>
                    <p className="text-sm text-[var(--dim)]">
                      {numFr(c.distanceKm)} km · {Math.round(c.cycleMin)} min de cycle · {VEHICLES[c.vehicule].label}
                      {c.note ? ` · ${c.note}` : ""}
                    </p>
                    <p className="text-sm text-[var(--dim)]">
                      Net <strong className={c.net >= 0 ? "text-[var(--accent-dark)]" : "text-[var(--red)]"}>{eur2(c.net)}</strong>
                      {c.netParHeureReel !== null ? ` · ${eur2(c.netParHeureReel)}/h réel` : ""}
                      {c.estimationGrille !== null
                        ? ` · grille estimée ${eur2(c.estimationGrille)}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      aria-label={`Modifier la course du ${dateFr(c.date)} à ${eur2(c.prixRecu)}`}
                      className="min-h-9 rounded-lg bg-[var(--surface2)] px-3 text-sm font-semibold text-[var(--text)]"
                      onClick={() => {
                        setEditingId(c.id);
                        setForm(formFromCourse(c));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Modifier
                    </button>
                    {confirmDeleteId === c.id ? (
                      <button
                        type="button"
                        aria-label={`Confirmer la suppression de la course du ${dateFr(c.date)}`}
                        className="min-h-9 rounded-lg bg-[var(--red)] px-3 text-sm font-bold text-white"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(c.id)}
                      >
                        Confirmer ?
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Supprimer la course du ${dateFr(c.date)} à ${eur2(c.prixRecu)}`}
                        className="min-h-9 rounded-lg bg-[var(--surface2)] px-3 text-sm font-semibold text-[var(--red)]"
                        onClick={() => setConfirmDeleteId(c.id)}
                      >
                        Supprimer
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------- Réglages ---------- */

const DEFAULTS_FORM = {
  pickupFee: "2",
  dropoffFee: "1",
  perKmProvince: "0,85",
  perKmParis: "0,80",
  minCourse: "3",
  uberFeePct: "5",
  cotisPct: "21,2",
  cibleHNet: "10",
  vehicleCostKm: "0,08",
  consoL100: "6",
  usureKm: "0,23",
};

function ReglagesTab(props: {
  settings: Settings;
  setNotice: (n: string) => void;
  onSaved: (s: Settings) => void;
}) {
  const s = props.settings;
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    pickupFee: String(s.pickupFee).replace(".", ","),
    dropoffFee: String(s.dropoffFee).replace(".", ","),
    perKmProvince: String(s.perKmProvince).replace(".", ","),
    perKmParis: String(s.perKmParis).replace(".", ","),
    minCourse: String(s.minCourse).replace(".", ","),
    uberFeePct: String(s.uberFeePct).replace(".", ","),
    cotisPct: String(s.cotisPct).replace(".", ","),
    cibleHNet: String(s.cibleHNet).replace(".", ","),
    vehicleCostKm: String(s.vehicleCostKm).replace(".", ","),
    consoL100: String(s.consoL100).replace(".", ","),
    usureKm: String(s.usureKm).replace(".", ","),
  }));
  const [vehicle, setVehicle] = useState<Vehicle>(s.vehicle);
  const [fuelType, setFuelType] = useState<FuelType>(s.fuelType);
  const [calibration, setCalibration] = useState(s.calibrationEnabled);

  const save = useMutation({
    mutationFn: () =>
      api.saveSettings({
        pickupFee: parseFr(form.pickupFee),
        dropoffFee: parseFr(form.dropoffFee),
        perKmProvince: parseFr(form.perKmProvince),
        perKmParis: parseFr(form.perKmParis),
        minCourse: parseFr(form.minCourse),
        uberFeePct: parseFr(form.uberFeePct),
        cotisPct: parseFr(form.cotisPct),
        cibleHNet: parseFr(form.cibleHNet),
        vehicle,
        vehicleCostKm: parseFr(form.vehicleCostKm),
        calibrationEnabled: calibration,
        fuelType,
        consoL100: parseFr(form.consoL100),
        usureKm: parseFr(form.usureKm),
      }),
    onSuccess: ({ settings }) => {
      props.setNotice("Réglages enregistrés. Le radar recalcule avec tes chiffres.");
      props.onSaved(settings);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => props.setNotice(`Enregistrement impossible : ${e.message}`),
  });

  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  return (
    <div className="space-y-5">
      <section aria-label="Grille tarifaire" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Grille Uber Eats</SectionTitle>
        <p className="mb-3 text-sm text-[var(--dim)]">
          Valeurs par défaut : grille officielle Uber France consultée le 20 décembre 2026. D'anciennes
          sources citent 1,90 € + 0,95 € et 0,76 €/km en province : si ton appli affiche autre chose,
          mets tes vrais chiffres ici, ils priment.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Prise en charge resto" unit="€" value={form.pickupFee} onChange={(v) => set({ pickupFee: v })} fieldProps={{ ...FIELDS.saveSettings.pickupFee }} />
          <NumberField label="Remise client" unit="€" value={form.dropoffFee} onChange={(v) => set({ dropoffFee: v })} fieldProps={{ ...FIELDS.saveSettings.dropoffFee }} />
          <NumberField label="Tarif km province" unit="€/km" value={form.perKmProvince} onChange={(v) => set({ perKmProvince: v })} fieldProps={{ ...FIELDS.saveSettings.perKmProvince }} />
          <NumberField label="Tarif km Paris" unit="€/km" value={form.perKmParis} onChange={(v) => set({ perKmParis: v })} fieldProps={{ ...FIELDS.saveSettings.perKmParis }} />
          <NumberField label="Minimum par course" unit="€" value={form.minCourse} onChange={(v) => set({ minCourse: v })} fieldProps={{ ...FIELDS.saveSettings.minCourse }} />
          <NumberField label="Frais de service Uber" unit="%" value={form.uberFeePct} onChange={(v) => set({ uberFeePct: v })} fieldProps={{ ...FIELDS.saveSettings.uberFeePct }} hint="Hors pourboire." />
        </div>
      </section>

      <section aria-label="Ton net" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Ton net</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Cotisations"
            unit="% du CA"
            value={form.cotisPct}
            onChange={(v) => set({ cotisPct: v })}
            fieldProps={{ ...FIELDS.saveSettings.cotisPct }}
            hint="21,2 % en prestations de services BIC 2026 ; 22,9 % avec versement libératoire, moins avec l'ACRE."
          />
          <NumberField
            label="Cible nette"
            unit="€/h réel"
            value={form.cibleHNet}
            onChange={(v) => set({ cibleHNet: v })}
            fieldProps={{ ...FIELDS.saveSettings.cibleHNet }}
            hint="GO au-dessus, LIMITE à partir de 75 % de la cible, REFUSE en dessous."
          />
          <div>
            <label htmlFor="settings-vehicule" className="mb-1 block text-sm font-medium text-[var(--text)]">Véhicule par défaut</label>
            <select
              id="settings-vehicule"
              aria-label="Véhicule par défaut"
              value={vehicle}
              onChange={(e) => {
                const veh = e.target.value as Vehicle;
                setVehicle(veh);
                set({ vehicleCostKm: String(VEHICLES[veh].costKm).replace(".", ",") });
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)]"
            >
              {(Object.keys(VEHICLES) as Vehicle[]).map((key) => (
                <option key={key} value={key}>{VEHICLES[key].label}</option>
              ))}
            </select>
          </div>
          <NumberField
            label="Coût véhicule"
            unit="€/km tout compris"
            value={form.vehicleCostKm}
            onChange={(v) => set({ vehicleCostKm: v })}
            fieldProps={{ ...FIELDS.saveSettings.vehicleCostKm }}
            hint="Pour vélo/scooter. En voiture, le radar calcule depuis le carburant ci-dessous."
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-carburant" className="mb-1 block text-sm font-medium text-[var(--text)]">
              Carburant voiture
            </label>
            <select
              id="settings-carburant"
              aria-label="Carburant de la voiture"
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value as FuelType)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)]"
            >
              {(Object.keys(FUEL_LABELS) as FuelType[]).map((key) => (
                <option key={key} value={key}>{FUEL_LABELS[key]}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[var(--dim)]">
              Prix médian des stations à moins de 8 km de Douai, mis à jour automatiquement.
            </p>
          </div>
          <NumberField
            label="Consommation voiture"
            unit="L/100 km"
            value={form.consoL100}
            onChange={(v) => set({ consoL100: v })}
            fieldProps={{ ...FIELDS.saveSettings.consoL100 }}
          />
          <NumberField
            label="Usure + entretien voiture"
            unit="€/km"
            value={form.usureKm}
            onChange={(v) => set({ usureKm: v })}
            fieldProps={{ ...FIELDS.saveSettings.usureKm }}
            hint="Pneus, freins, vidange, décote… hors carburant."
          />
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-[var(--text)]">
          <input
            type="checkbox"
            aria-label="Calibration automatique sur mon historique"
            checked={calibration}
            onChange={(e) => setCalibration(e.target.checked)}
            className="h-6 w-6 accent-[#06c167]"
          />
          Calibration automatique sur mon historique de courses
        </label>
      </section>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => save.mutate()}
          className="min-h-12 flex-1 rounded-xl bg-[var(--accent)] text-base font-bold text-[var(--on-accent)] disabled:opacity-50"
        >
          {save.isPending ? "Enregistrement…" : "Enregistrer les réglages"}
        </button>
        <button
          type="button"
          onClick={() => {
            setForm({ ...DEFAULTS_FORM });
            props.setNotice("Grille officielle restaurée dans le formulaire — pense à enregistrer.");
          }}
          className="min-h-12 rounded-xl bg-[var(--surface2)] px-4 font-semibold text-[var(--text)]"
        >
          Grille officielle
        </button>
      </div>

      <section aria-label="Sources et méthode" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <SectionTitle>Sources et méthode</SectionTitle>
        <p className="text-sm text-[var(--dim)]">
          Estimation = max(minimum, base + km) × multiplicateur + prime, puis frais Uber, cotisations et
          coût véhicule retirés. Le net par heure réel divise par le cycle complet : trajet + attente
          restaurant + attente avant la course suivante. C'est ce dernier chiffre qui dit si la soirée
          vaut le coup, pas le tarif affiché par l'appli.
        </p>
        <SourcesList />
      </section>
    </div>
  );
}

/* ---------- Racine ---------- */

export function App() {
  const [tab, setTab] = useState<Tab>("radar");
  const [notice, setNotice] = useState("");
  const [input, setInput] = useState<EstimateInput>({
    approcheKm: 1,
    livraisonKm: 2.5,
    dureeMin: 14,
    attenteRestoMin: 5,
    attenteEntreMin: 14,
    multiplicateur: 1,
    prime: 0,
    pourboire: 0,
    prixPropose: "",
    zone: "province",
    vehicle: "velo_elec",
    coutKm: VEHICLES.velo_elec.costKm,
    fuelType: "gazole",
    consoL100: 6,
    usureKm: 0.23,
  });
  const [form, setForm] = useState<CourseForm>({ ...EMPTY_FORM });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [vehicleSynced, setVehicleSynced] = useState(false);

  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const queryClient = useQueryClient();
  const refreshFuel = useMutation({
    mutationFn: () => api.refreshFuel({}),
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const [fuelAutoTried, setFuelAutoTried] = useState(false);

  // Prix du carburant : mise à jour automatique à l'ouverture si le relevé
  // est absent ou vieux de plus de 12 heures.
  useEffect(() => {
    if (!state.data || fuelAutoTried) return;
    const fetchedAt = state.data.fuelFetchedAt;
    const stale =
      !state.data.fuel ||
      !fetchedAt ||
      Date.now() - new Date(fetchedAt).getTime() > 12 * 60 * 60 * 1000;
    if (stale) {
      setFuelAutoTried(true);
      refreshFuel.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data, fuelAutoTried]);

  useEffect(() => {
    if (state.data && !vehicleSynced) {
      setVehicleSynced(true);
      setInput((prev) => ({
        ...prev,
        vehicle: state.data.settings.vehicle,
        coutKm: state.data.settings.vehicleCostKm,
        fuelType: state.data.settings.fuelType,
        consoL100: state.data.settings.consoL100,
        usureKm: state.data.settings.usureKm,
      }));
      setForm((prev) => ({
        ...prev,
        vehicule: state.data.settings.vehicle,
        coutKm: String(state.data.settings.vehicleCostKm).replace(".", ","),
      }));
    }
  }, [state.data, vehicleSynced]);

  const tabs: { key: Tab; label: string }[] = [
    { key: "radar", label: "Radar" },
    { key: "historique", label: "Historique" },
    { key: "reglages", label: "Réglages" },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-3xl px-4 pt-4 pb-32">
        {state.isPending && (
          <p className="py-16 text-center text-[var(--dim)]">Allumage du radar…</p>
        )}
        {state.error && (
          <div className="rounded-[var(--radius)] bg-[var(--red-bg)] p-4 text-[var(--text)]">
            <p className="font-semibold">Le radar n'a pas pu charger tes données.</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{state.error.message}</p>
            <button
              type="button"
              onClick={() => state.refetch()}
              className="mt-3 min-h-11 rounded-xl bg-[var(--accent)] px-4 font-bold text-[var(--on-accent)]"
            >
              Réessayer
            </button>
          </div>
        )}
        {state.data && (
          <>
            {notice && (
              <p role="status" className="mb-4 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--text)]">
                {notice}
              </p>
            )}
            {tab === "radar" && (
              <RadarTab
                settings={state.data.settings}
                stats={state.data.stats}
                fuel={state.data.fuel}
                fuelStatus={state.data.fuelStatus}
                fuelMutation={refreshFuel}
                input={input}
                setInput={setInput}
                onLogThis={(prefill) => {
                  setEditingId(null);
                  setForm({ ...EMPTY_FORM, ...prefill });
                  setNotice("Course pré-remplie depuis le radar : corrige le montant réellement reçu, puis enregistre.");
                  setTab("historique");
                  window.scrollTo({ top: 0 });
                }}
              />
            )}
            {tab === "historique" && (
              <HistoriqueTab
                settings={state.data.settings}
                courses={state.data.courses}
                stats={state.data.stats}
                form={form}
                setForm={setForm}
                editingId={editingId}
                setEditingId={setEditingId}
                notice={notice}
                setNotice={setNotice}
              />
            )}
            {tab === "reglages" && (
              <ReglagesTab
                key={JSON.stringify(state.data.settings)}
                settings={state.data.settings}
                setNotice={setNotice}
                onSaved={(saved) =>
                  setInput((prev) => ({
                    ...prev,
                    vehicle: saved.vehicle,
                    coutKm: saved.vehicleCostKm,
                    fuelType: saved.fuelType,
                    consoL100: saved.consoL100,
                    usureKm: saved.usureKm,
                  }))
                }
              />
            )}
          </>
        )}
      </main>

      <nav
        aria-label="Sections du radar"
        className="pb-safe fixed right-0 bottom-0 left-0 border-t border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="mx-auto flex max-w-3xl">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => {
                setTab(t.key);
                window.scrollTo({ top: 0 });
              }}
              className={`min-h-14 flex-1 font-condensed text-xl font-semibold tracking-wide uppercase ${
                tab === t.key ? "text-[var(--accent-dark)]" : "text-[var(--dim)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
