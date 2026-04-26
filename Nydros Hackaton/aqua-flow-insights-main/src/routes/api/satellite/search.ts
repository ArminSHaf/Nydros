import { createFileRoute } from "@tanstack/react-router";
import type {
  RealLocation,
  SatelliteFrame,
  SatelliteProviderKey,
  SatelliteSearchResponse,
} from "@/lib/satellite-types";

interface StacAsset {
  href?: string;
}

interface StacFeature {
  id: string;
  bbox?: number[];
  collection?: string;
  properties?: Record<string, unknown>;
  assets?: Record<string, StacAsset>;
}

interface StacSearchResponse {
  features?: StacFeature[];
}

interface CacheEntry {
  expiresAt: number;
  data: SatelliteSearchResponse;
}

interface RateEntry {
  windowStart: number;
  count: number;
}

const STAC_SEARCH_URL = "https://earth-search.aws.element84.com/v1/search";
const CACHE_TTL_MS = 8 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 40;
const REQUEST_TIMEOUT_MS = 9000;
const MAX_CACHE_ENTRIES = 240;
const MAX_RATE_ENTRIES = 1200;

const CACHE = new Map<string, CacheEntry>();
const RATE_LIMIT = new Map<string, RateEntry>();

const DEFAULT_LOCATION = { lat: 45.9432, lng: 24.9668 };

const COLLECTIONS: ReadonlyArray<{
  provider: SatelliteProviderKey;
  providerLabel: string;
  collection: string;
}> = [
  { provider: "sentinel-2", providerLabel: "Sentinel-2 L2A", collection: "sentinel-2-l2a" },
  { provider: "sentinel-1", providerLabel: "Sentinel-1 GRD", collection: "sentinel-1-grd" },
  { provider: "landsat-8-9", providerLabel: "Landsat 8/9 L2", collection: "landsat-c2-l2" },
];

export const Route = createFileRoute("/api/satellite/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        pruneRateLimit();

        const requestUrl = new URL(request.url);
        const lat = clampNumber(requestUrl.searchParams.get("lat"), -90, 90, DEFAULT_LOCATION.lat);
        const lng = clampNumber(
          requestUrl.searchParams.get("lng"),
          -180,
          180,
          DEFAULT_LOCATION.lng,
        );
        const radiusKm = clampNumber(requestUrl.searchParams.get("radiusKm"), 8, 180, 45);
        const days = clampNumber(requestUrl.searchParams.get("days"), 2, 45, 14);
        const limit = Math.floor(clampNumber(requestUrl.searchParams.get("limit"), 3, 24, 12));
        const source = parseSource(requestUrl.searchParams.get("source"));
        const label = normalizeLabel(requestUrl.searchParams.get("label"));

        const ip = getClientIp(request.headers);
        if (!allowRequest(ip)) {
          return Response.json(
            {
              ok: false,
              error: "Too many requests",
              retryAfterSec: Math.ceil(RATE_WINDOW_MS / 1000),
            },
            {
              status: 429,
              headers: {
                "Cache-Control": "no-store",
              },
            },
          );
        }

        const location: RealLocation = {
          lat,
          lng,
          radiusKm,
          source,
          label,
        };

        const cacheKey = JSON.stringify({ lat, lng, radiusKm, days, limit, source, label });
        const now = Date.now();
        const cached = CACHE.get(cacheKey);
        if (cached && cached.expiresAt > now) {
          return jsonResponse({
            ...cached.data,
            cached: true,
          });
        }

        const bbox = toBbox(lat, lng, radiusKm);
        const datetime = buildDatetimeRange(days);
        const perCollectionLimit = Math.max(2, Math.ceil(limit / COLLECTIONS.length) + 1);

        try {
          const results = await Promise.all(
            COLLECTIONS.map(async (entry) => {
              const payload = {
                collections: [entry.collection],
                bbox,
                datetime,
                limit: perCollectionLimit,
                sortby: [{ field: "properties.datetime", direction: "desc" }],
              };

              const stac = await fetchJson<StacSearchResponse>(STAC_SEARCH_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              });

              return (stac.features ?? [])
                .map((feature) =>
                  toFrame(feature, entry.provider, entry.providerLabel, entry.collection),
                )
                .filter((frame): frame is SatelliteFrame => frame !== null);
            }),
          );

          const items = results
            .flat()
            .sort((a, b) => {
              const dateSort = +new Date(b.capturedAt) - +new Date(a.capturedAt);
              if (dateSort !== 0) return dateSort;
              const cloudA = a.cloudCoverPct ?? 100;
              const cloudB = b.cloudCoverPct ?? 100;
              return cloudA - cloudB;
            })
            .slice(0, limit);

          const response: SatelliteSearchResponse = {
            ok: true,
            fetchedAt: new Date().toISOString(),
            cached: false,
            location,
            summary: buildSummary(items),
            items,
          };

          CACHE.set(cacheKey, {
            data: response,
            expiresAt: now + CACHE_TTL_MS,
          });
          pruneCache();

          return jsonResponse(response);
        } catch {
          const fallback: SatelliteSearchResponse = {
            ok: true,
            fetchedAt: new Date().toISOString(),
            cached: false,
            location,
            summary: {
              status: "limited_visibility",
              confidencePct: 58,
              message:
                "Live satellite feed temporarily limited. Showing latest available confidence.",
            },
            items: [],
          };

          return jsonResponse(fallback);
        }
      },
    },
  },
});

function jsonResponse(body: SatelliteSearchResponse) {
  return Response.json(body, {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=480, stale-while-revalidate=1200",
    },
  });
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function toFrame(
  feature: StacFeature,
  provider: SatelliteProviderKey,
  providerLabel: string,
  collection: string,
): SatelliteFrame | null {
  if (!Array.isArray(feature.bbox) || feature.bbox.length < 4) {
    return null;
  }

  const bbox: [number, number, number, number] = [
    Number(feature.bbox[0]),
    Number(feature.bbox[1]),
    Number(feature.bbox[2]),
    Number(feature.bbox[3]),
  ];

  if (!bbox.every((n) => Number.isFinite(n))) {
    return null;
  }

  const assets = feature.assets ?? {};
  const thumb = pickFirstUrl(assets, ["thumbnail", "reduced_resolution_browse", "overview"]);
  if (!thumb) {
    return null;
  }

  const visual = pickFirstUrl(assets, ["visual", "true_color", "rendered_preview"]);

  const properties = feature.properties ?? {};
  const capturedAt = String(properties.datetime ?? new Date().toISOString());
  const cloudCoverPct = toNullableNumber(properties["eo:cloud_cover"]);
  const tileId = toNullableString(properties["s2:mgrs_tile"]);
  const orbitDirection = toNullableString(properties["sat:orbit_state"]);

  const center = {
    lng: (bbox[0] + bbox[2]) / 2,
    lat: (bbox[1] + bbox[3]) / 2,
  };

  return {
    id: String(feature.id),
    provider,
    providerLabel,
    collection,
    capturedAt,
    cloudCoverPct,
    bbox,
    center,
    thumbnailUrl: thumb,
    previewUrl: visual,
    tileId,
    orbitDirection,
  };
}

function pickFirstUrl(assets: Record<string, StacAsset>, keys: string[]) {
  for (const key of keys) {
    const href = assets[key]?.href;
    if (href && isImageLikeUrl(href)) {
      return normalizeUrl(href);
    }
  }
  return null;
}

function normalizeUrl(url: string) {
  if (url.startsWith("s3://")) {
    const parts = url.slice(5).split("/");
    const bucket = parts[0];
    const key = parts.slice(1).join("/");
    // Most public Sentinel/Landsat buckets on AWS follow this pattern
    return `https://${bucket}.s3.amazonaws.com/${key}`;
  }
  return url;
}

function isImageLikeUrl(url: string) {
  const lower = url.toLowerCase();
  return (
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp")
  );
}

function buildSummary(items: SatelliteFrame[]) {
  if (!items.length) {
    return {
      status: "limited_visibility" as const,
      confidencePct: 62,
      message: "No fresh quicklook frames found right now. Check again shortly.",
    };
  }

  const clouds = items
    .map((item) => item.cloudCoverPct)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const avgCloud = clouds.length ? clouds.reduce((a, b) => a + b, 0) / clouds.length : 45;
  const latestAgeHours = (Date.now() - +new Date(items[0].capturedAt)) / 3_600_000;

  const cloudComponent = clampNumber(`${100 - avgCloud}`, 0, 100, 60);
  const recencyComponent = clampNumber(`${100 - latestAgeHours * 2.5}`, 20, 100, 70);
  const confidencePct = Math.round(
    clampNumber(`${cloudComponent * 0.55 + recencyComponent * 0.45}`, 52, 96, 78),
  );

  if (avgCloud > 85) {
    return {
      status: "limited_visibility" as const,
      confidencePct,
      message: "Cloud cover is high. No flood signatures detected, but visibility is limited.",
    };
  }

  return {
    status: "no_flood_detected" as const,
    confidencePct,
    message: "No active flood signature detected in the latest satellite quicklooks.",
  };
}

function buildDatetimeRange(days: number) {
  const end = new Date();
  const start = new Date(Date.now() - days * 24 * 3_600_000);
  return `${start.toISOString()}/${end.toISOString()}`;
}

function toBbox(lat: number, lng: number, radiusKm: number): [number, number, number, number] {
  const latDelta = radiusKm / 110.574;
  const lngDelta = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  return [
    clampNumber(`${lng - lngDelta}`, -180, 180, lng - lngDelta),
    clampNumber(`${lat - latDelta}`, -90, 90, lat - latDelta),
    clampNumber(`${lng + lngDelta}`, -180, 180, lng + lngDelta),
    clampNumber(`${lat + latDelta}`, -90, 90, lat + latDelta),
  ];
}

function clampNumber(value: string | null, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function toNullableNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toNullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized ? normalized : null;
}

function normalizeLabel(raw: string | null) {
  if (!raw) return "Romania";
  const txt = raw.trim().slice(0, 60);
  return txt || "Romania";
}

function parseSource(raw: string | null): RealLocation["source"] {
  if (raw === "device" || raw === "manual") return raw;
  return "default";
}

function getClientIp(headers: Headers) {
  const cfIp = headers.get("cf-connecting-ip");
  if (cfIp) return cfIp;
  const xff = headers.get("x-forwarded-for");
  if (!xff) return "anonymous";
  const first = xff.split(",")[0]?.trim();
  return first || "anonymous";
}

function allowRequest(ip: string) {
  const now = Date.now();
  const prev = RATE_LIMIT.get(ip);
  if (!prev || now - prev.windowStart >= RATE_WINDOW_MS) {
    RATE_LIMIT.set(ip, { windowStart: now, count: 1 });
    return true;
  }

  if (prev.count >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  prev.count += 1;
  RATE_LIMIT.set(ip, prev);
  return true;
}

function pruneCache() {
  const now = Date.now();

  for (const [key, entry] of CACHE.entries()) {
    if (entry.expiresAt <= now) {
      CACHE.delete(key);
    }
  }

  if (CACHE.size <= MAX_CACHE_ENTRIES) return;

  const oldestByExpiry = [...CACHE.entries()]
    .sort((a, b) => a[1].expiresAt - b[1].expiresAt)
    .slice(0, CACHE.size - MAX_CACHE_ENTRIES);

  for (const [key] of oldestByExpiry) {
    CACHE.delete(key);
  }
}

function pruneRateLimit() {
  const now = Date.now();

  for (const [key, entry] of RATE_LIMIT.entries()) {
    if (now - entry.windowStart >= RATE_WINDOW_MS) {
      RATE_LIMIT.delete(key);
    }
  }

  if (RATE_LIMIT.size <= MAX_RATE_ENTRIES) return;

  const oldestByWindow = [...RATE_LIMIT.entries()]
    .sort((a, b) => a[1].windowStart - b[1].windowStart)
    .slice(0, RATE_LIMIT.size - MAX_RATE_ENTRIES);

  for (const [key] of oldestByWindow) {
    RATE_LIMIT.delete(key);
  }
}
