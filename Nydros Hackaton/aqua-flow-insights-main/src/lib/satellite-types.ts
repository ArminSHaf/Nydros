export type SatelliteProviderKey = "sentinel-2" | "sentinel-1" | "landsat-8-9";

export interface SatelliteFrame {
  id: string;
  provider: SatelliteProviderKey;
  providerLabel: string;
  collection: string;
  capturedAt: string;
  cloudCoverPct: number | null;
  bbox: [number, number, number, number];
  center: { lat: number; lng: number };
  thumbnailUrl: string;
  previewUrl: string | null;
  tileId: string | null;
  orbitDirection: string | null;
}

export interface RealLocation {
  lat: number;
  lng: number;
  radiusKm: number;
  label: string;
  source: "default" | "device" | "manual";
}

export interface SatelliteSearchSummary {
  status: "no_flood_detected" | "limited_visibility";
  confidencePct: number;
  message: string;
}

export interface SatelliteSearchResponse {
  ok: true;
  fetchedAt: string;
  cached: boolean;
  location: RealLocation;
  summary: SatelliteSearchSummary;
  items: SatelliteFrame[];
}
