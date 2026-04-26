// Mock scenario data for Nydros — Galați and Valencia
// All polygons are derived procedurally around scenario centers so we don't
// depend on external GIS sources.

export type ScenarioId = "galati" | "valencia";

export interface TimelineEvent {
  id: string;
  t: number; // 0..1
  label: string;
  kind: "rain" | "detect" | "gates" | "recharge" | "bank" | "peak";
}

export interface GateData {
  id: string;
  name: string;
  lng: number;
  lat: number;
  opening: number;        // %
  contributionM3: number;
  flow: number;           // m³/s
  status: "Recommended" | "Active" | "Closed";
  activatesAt: number;    // 0..1
}

export interface RechargeData {
  id: string;
  name: string;
  lng: number;
  lat: number;
  capacityM3: number;
  receivingM3: number;
  status: "Stable" | "Near capacity";
  estimatedPct: number; // estimated capacity %
  activatesAt: number;
}

export interface ScenarioData {
  id: ScenarioId;
  name: string;
  region: string;
  year: number;
  center: [number, number]; // [lng, lat]
  zoom: number;
  rainfallMm: number;
  areaKm2: number;
  incomingWaterM3: number;
  runoffM3: number;
  divertibleM3: number;
  bankedWaterM3: number;
  potentialWRC: number;
  peakReductionPct: number;
  confidence: number;
  runoffCoefficient: number;
  diversionEfficiency: number;
  rechargeEfficiency: number;
  description: string;
  timeline: TimelineEvent[];
  gates: GateData[];
  recharge: RechargeData[];
  river: [number, number][];     // polyline
  canals: [number, number][][];  // polylines
  flood: [number, number][];     // polygon ring
  buildings: [number, number][][]; // polygon rings
}

// ---- helpers ----
const km = (lat: number) => 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
const km2lat = 1 / 110.574;

function ring(center: [number, number], rxKm: number, ryKm: number, points = 48, jitter = 0.06, rotation = 0): [number, number][] {
  const [lng, lat] = center;
  const out: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2 + rotation;
    const j = 1 + (Math.sin(i * 1.7) + Math.cos(i * 2.3)) * jitter;
    const dx = Math.cos(a) * rxKm * j * km(lat);
    const dy = Math.sin(a) * ryKm * j * km2lat;
    out.push([lng + dx, lat + dy]);
  }
  out.push(out[0]);
  return out;
}

function rect(center: [number, number], wKm: number, hKm: number, rotation = 0): [number, number][] {
  const [lng, lat] = center;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const corners: [number, number][] = [
    [-wKm / 2, -hKm / 2],
    [wKm / 2, -hKm / 2],
    [wKm / 2, hKm / 2],
    [-wKm / 2, hKm / 2],
  ].map(([x, y]) => [x * c - y * s, x * s + y * c]) as [number, number][];
  const out: [number, number][] = corners.map(([dxKm, dyKm]) => [lng + dxKm * km(lat), lat + dyKm * km2lat]);
  out.push(out[0]);
  return out;
}

function buildingsAround(center: [number, number], count: number, spreadKm: number, sizeKm = 0.06): [number, number][][] {
  const out: [number, number][][] = [];
  for (let i = 0; i < count; i++) {
    const a = (i * 137.5) * (Math.PI / 180);
    const r = Math.sqrt((i + 1) / count) * spreadKm;
    const [lng, lat] = center;
    const cx = lng + Math.cos(a) * r * km(lat);
    const cy = lat + Math.sin(a) * r * km2lat;
    const w = sizeKm * (0.7 + (i % 7) * 0.15);
    const h = sizeKm * (0.7 + (i % 5) * 0.18);
    out.push(rect([cx, cy], w, h, (i * 0.31) % Math.PI));
  }
  return out;
}

function river(start: [number, number], end: [number, number], wiggleKm = 0.6, segments = 28): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const lng = start[0] + (end[0] - start[0]) * t;
    const lat = start[1] + (end[1] - start[1]) * t;
    const perpLng = -(end[1] - start[1]);
    const perpLat = (end[0] - start[0]);
    const norm = Math.hypot(perpLng, perpLat) || 1;
    const w = Math.sin(t * Math.PI * 3) * wiggleKm;
    out.push([lng + (perpLng / norm) * w * km(lat), lat + (perpLat / norm) * w * km2lat]);
  }
  return out;
}

// Generate a rounded rectangle polygon
function roundedRect(
  center: [number, number],
  width: number,
  height: number,
  radius: number,
  steps: number = 8
): [number, number][] {
  const [cx, cy] = center;
  const halfW = width / 2;
  const halfH = height / 2;
  const pts: [number, number][] = [];

  // top right
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([cx + (halfW - radius + Math.cos(a) * radius) * km(cy), cy + (halfH - radius + Math.sin(a) * radius) * km2lat]);
  }
  // top left
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI / 2) + (i / steps) * (Math.PI / 2);
    pts.push([cx + (-halfW + radius + Math.cos(a) * radius) * km(cy), cy + (halfH - radius + Math.sin(a) * radius) * km2lat]);
  }
  // bottom left
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (i / steps) * (Math.PI / 2);
    pts.push([cx + (-halfW + radius + Math.cos(a) * radius) * km(cy), cy + (-halfH + radius + Math.sin(a) * radius) * km2lat]);
  }
  // bottom right
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * 1.5) + (i / steps) * (Math.PI / 2);
    pts.push([cx + (halfW - radius + Math.cos(a) * radius) * km(cy), cy + (-halfH + radius + Math.sin(a) * radius) * km2lat]);
  }
  pts.push(pts[0]); // close loop
  return pts;
}

// ---- Galați ----
const galatiCenter: [number, number] = [27.70, 45.63];
const galatiGates: GateData[] = [
  { id: "g01", name: "Gate G-01", lng: 27.746, lat: 45.55, opening: 35, contributionM3: 176_000, flow: 14.2, status: "Recommended", activatesAt: 0.55 },
  { id: "g02", name: "Gate G-02", lng: 27.80, lat: 45.64, opening: 25, contributionM3: 126_000, flow: 10.4, status: "Recommended", activatesAt: 0.58 },
  { id: "g03", name: "Gate G-03", lng: 27.78, lat: 45.59, opening: 18, contributionM3: 91_000, flow: 7.8, status: "Recommended", activatesAt: 0.60 },
];
const galatiRecharge: RechargeData[] = [
  { id: "pechea-east", name: "Pechea East Recharge", lng: 27.812652, lat: 45.641856, capacityM3: 240_000, receivingM3: 176_000, status: "Stable", estimatedPct: 73, activatesAt: 0.70 },
  { id: "slobozia-conachi", name: "Slobozia Conachi Buffer", lng: 27.768053, lat: 45.557851, capacityM3: 220_000, receivingM3: 142_000, status: "Stable", estimatedPct: 65, activatesAt: 0.72 },
  { id: "piscu-agricultural", name: "Piscu Agricultural Sink", lng: 27.746951, lat: 45.507711, capacityM3: 200_000, receivingM3: 118_000, status: "Near capacity", estimatedPct: 30, activatesAt: 0.74 },
  { id: "suhu-upstream", name: "Suhu Upstream Inlet", lng: 27.814112, lat: 45.719045, capacityM3: 210_000, receivingM3: 156_000, status: "Stable", estimatedPct: 50, activatesAt: 0.75 },
  { id: "cuza-voda", name: "Cuza Vodă Diversion", lng: 27.784498, lat: 45.597761, capacityM3: 225_000, receivingM3: 132_000, status: "Stable", estimatedPct: 45, activatesAt: 0.73 },
];

// ---- Valencia ----
const valenciaCenter: [number, number] = [-0.4183, 39.4288];
const valenciaGates: GateData[] = [
  { id: "v1", name: "Poyo–Torrent Control", lng: -0.4350, lat: 39.4350, opening: 30, contributionM3: 345_000, flow: 23.5, status: "Recommended", activatesAt: 0.55 },
  { id: "v2", name: "Paiporta Relief Gate", lng: -0.4183, lat: 39.4288, opening: 28, contributionM3: 322_000, flow: 21.8, status: "Recommended", activatesAt: 0.58 },
  { id: "v3", name: "Massanassa–Catarroja Bypass", lng: -0.4100, lat: 39.4180, opening: 22, contributionM3: 253_000, flow: 17.2, status: "Recommended", activatesAt: 0.60 },
  { id: "v4", name: "Picassent–Albufera Route", lng: -0.4050, lat: 39.4100, opening: 20, contributionM3: 230_000, flow: 15.6, status: "Recommended", activatesAt: 0.62 },
];
const valenciaRecharge: RechargeData[] = [
  { id: "v04", name: "Pla de Quart Buffer", lng: -0.4450, lat: 39.4400, capacityM3: 450_000, receivingM3: 345_000, status: "Stable", estimatedPct: 55, activatesAt: 0.74 },
  { id: "v09", name: "Albufera Rice Fields Buffer", lng: -0.3950, lat: 39.4000, capacityM3: 390_000, receivingM3: 322_000, status: "Stable", estimatedPct: 60, activatesAt: 0.76 },
];

const galatiTimeline: TimelineEvent[] = [
  { id: "t0", t: 0.00, label: "Normal river level", kind: "rain" },
  { id: "t1", t: 0.18, label: "Rainfall starts", kind: "rain" },
  { id: "t2", t: 0.34, label: "Flood pressure rises", kind: "detect" },
  { id: "t3", t: 0.46, label: "Flood extent detected", kind: "peak" },
  { id: "t4", t: 0.60, label: "Gates open", kind: "gates" },
  { id: "t5", t: 0.78, label: "Flow reaches recharge", kind: "recharge" },
  { id: "t6", t: 0.92, label: "Water bank updated", kind: "bank" },
];

const valenciaTimeline: TimelineEvent[] = [
  { id: "t0", t: 0.00, label: "Normal river level", kind: "rain" },
  { id: "t1", t: 0.16, label: "Heavy rainfall starts", kind: "rain" },
  { id: "t2", t: 0.32, label: "Urban runoff rises", kind: "detect" },
  { id: "t3", t: 0.45, label: "Flood extent detected", kind: "peak" },
  { id: "t4", t: 0.60, label: "Diversion gates open", kind: "gates" },
  { id: "t5", t: 0.78, label: "Recharge routing active", kind: "recharge" },
  { id: "t6", t: 0.92, label: "Water bank updated", kind: "bank" },
];

export const scenarios: Record<ScenarioId, ScenarioData> = {
  galati: {
    id: "galati",
    name: "Galați Floods",
    region: "Galați, Romania",
    year: 2024,
    center: [27.75, 45.63],
    zoom: 11.5,
    rainfallMm: 225,
    areaKm2: 120,
    incomingWaterM3: 27_000_000,
    runoffM3: 16_200_000,
    divertibleM3: 2_450_000,
    bankedWaterM3: 2_050_000,
    potentialWRC: 2_050_000,
    peakReductionPct: 12.6,
    confidence: 85,
    runoffCoefficient: 0.6,
    diversionEfficiency: 0.15,
    rechargeEfficiency: 0.83,
    description: "Peak diversion into agricultural zones to alleviate urban risk.",
    timeline: galatiTimeline,
    gates: galatiGates,
    recharge: galatiRecharge,
    river: river([27.65, 45.58], [27.75, 45.68], 0.9, 30),
    canals: [
      river([27.70, 45.63], [27.74, 45.72], 0.25, 14),
      river([27.70, 45.63], [27.71, 45.64], 0.22, 14),
      river([27.70, 45.63], [27.68, 45.59], 0.28, 14),
    ],
    flood: roundedRect([27.77, 45.60], 10, 6, 1.5, 8),
    buildings: buildingsAround(galatiCenter, 70, 1.6, 0.05),
  },
  valencia: {
    id: "valencia",
    name: "Valencia Floods",
    region: "Valencia, Spain",
    year: 2024,
    center: valenciaCenter,
    zoom: 12.0,
    rainfallMm: 210,
    areaKm2: 95,
    incomingWaterM3: 19_950_000,
    runoffM3: 12_200_000,
    divertibleM3: 1_650_000,
    bankedWaterM3: 1_150_000,
    potentialWRC: 1_150_000,
    peakReductionPct: 9.8,
    confidence: 82,
    runoffCoefficient: 0.75,
    diversionEfficiency: 0.135,
    rechargeEfficiency: 0.7,
    description: "Urban flood pressure, river overflow and recharge routing.",
    timeline: valenciaTimeline,
    gates: valenciaGates,
    recharge: valenciaRecharge,
    river: river([-0.45, 39.45], [-0.30, 39.49], 0.7, 32),
    canals: [
      river([-0.376, 39.470], [-0.349, 39.481], 0.18, 14),
      river([-0.376, 39.470], [-0.405, 39.485], 0.20, 14),
      river([-0.376, 39.470], [-0.357, 39.449], 0.22, 14),
    ],
    flood: roundedRect(valenciaCenter, 14, 8, 2, 8),
    buildings: buildingsAround(valenciaCenter, 110, 1.9, 0.045),
  },
};

// Core formulas exposed for use anywhere in the app.
export function rainfallVolumeM3(rainfallMm: number, areaKm2: number) {
  return (rainfallMm / 1000) * areaKm2 * 1_000_000;
}
export function runoffVolumeM3(rainfallMm: number, areaKm2: number, coeff: number) {
  return rainfallVolumeM3(rainfallMm, areaKm2) * coeff;
}
export function divertibleVolumeM3(runoff: number, divEff: number) { return runoff * divEff; }
export function bankedWaterM3Calc(divertible: number, rechargeEff: number) { return divertible * rechargeEff; }
export function potentialWRC(banked: number) { return Math.round(banked); }

export const COEFFS = {
  agricultural: 0.45,
  urban: 0.75,
  mixed: 0.55,
  diversionMin: 0.12,
  diversionMax: 0.18,
  rechargeEfficiency: 0.7,
};

// Number formatting helpers (Apple-style compact).
export function fmtCompact(n: number): string {
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (Math.abs(n) >= 1_000) return Math.round(n / 1_000) + "k";
  return Math.round(n).toString();
}
export function fmtPct(n: number, digits = 1): string {
  return n.toFixed(digits).replace(/\.0$/, "") + "%";
}
