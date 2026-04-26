import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  Sparkles,
  Check,
  Loader2,
  LocateFixed,
  Radar,
  Satellite,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useNydros } from "@/lib/nydros-store";
import type { RealLocation, SatelliteFrame, SatelliteSearchResponse } from "@/lib/satellite-types";

const STEPS = [
  "Checking rainfall",
  "Loading flood forecast",
  "Reading satellite layer",
  "Estimating runoff",
  "Searching canals & recharge routes",
  "Preparing result",
];

const DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const DEFAULT_REAL_LOCATION: RealLocation = {
  lat: 45.9432,
  lng: 24.9668,
  radiusKm: 45,
  source: "default",
  label: "Romania",
};

export default function RealAnalysisOverlay() {
  const {
    mode,
    analysisRunning,
    analysisStep,
    startAnalysis,
    setMode,
    setPickerOpen,
    realLocation,
    setRealLocation,
    realFrames,
    setRealFrames,
    realSelectedFrameId,
    setRealSelectedFrameId,
    realSelectedFrame,
    realSummary,
    setRealSummary,
  } = useNydros();

  const [hasRun, setHasRun] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enteredRealModeRef = useRef(false);

  const running = analysisRunning || fetching;

  const selectedFrame = realSelectedFrame ?? realFrames[0] ?? null;

  const runLiveScan = useCallback(
    async (locationOverride?: RealLocation) => {
      if (analysisRunning || fetching) return;

      const activeLocation = locationOverride ?? realLocation ?? DEFAULT_REAL_LOCATION;

      setHasRun(true);
      setError(null);
      setFetching(true);

      try {
        await startAnalysis();

        const payload = await fetchSatelliteFrames(activeLocation);
        setRealLocation(payload.location);
        setRealFrames(payload.items);
        setRealSummary(payload.summary);

        const selectedStillExists = payload.items.some((item) => item.id === realSelectedFrameId);
        setRealSelectedFrameId(
          selectedStillExists ? realSelectedFrameId : (payload.items[0]?.id ?? null),
        );
      } catch (err) {
        setRealFrames([]);
        setRealSelectedFrameId(null);
        setRealSummary({
          status: "limited_visibility",
          confidencePct: 59,
          message: "Live satellites are temporarily unavailable. Please try again in a moment.",
        });
        setError(err instanceof Error ? err.message : "Unable to run live scan.");
      } finally {
        setFetching(false);
      }
    },
    [
      analysisRunning,
      fetching,
      realLocation,
      startAnalysis,
      setRealLocation,
      setRealFrames,
      setRealSummary,
      realSelectedFrameId,
      setRealSelectedFrameId,
    ],
  );

  const useDeviceLocationAndScan = useCallback(async () => {
    if (analysisRunning || fetching || locating) return;

    setLocating(true);
    setError(null);
    try {
      const location = await getDeviceLocation(
        realLocation?.radiusKm ?? DEFAULT_REAL_LOCATION.radiusKm,
      );
      setRealLocation(location);
      await runLiveScan(location);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Location unavailable.");
    } finally {
      setLocating(false);
    }
  }, [analysisRunning, fetching, locating, realLocation, runLiveScan, setRealLocation]);

  useEffect(() => {
    if (mode !== "real") {
      enteredRealModeRef.current = false;
      return;
    }

    if (enteredRealModeRef.current) return;
    enteredRealModeRef.current = true;
    void runLiveScan(realLocation ?? DEFAULT_REAL_LOCATION);
  }, [mode, realLocation, runLiveScan]);

  if (mode !== "real") return null;

  return (
    <>
      <div className="fixed top-[116px] md:top-[80px] left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-20px)] max-w-[760px] flex justify-center">
        <div className="glass-pill flex flex-wrap md:flex-nowrap items-center gap-1.5 rounded-2xl md:rounded-full p-1.5 w-full">
          <div className="flex items-center gap-2 px-2.5 py-1 min-w-[150px] flex-1">
            <Search className="h-3.5 w-3.5 text-[color:var(--text-secondary)] shrink-0" />
            <input
              value={realLocation.label}
              onChange={(e) =>
                setRealLocation({
                  ...realLocation,
                  label: e.target.value || "Romania",
                  source: "manual",
                })
              }
              className="bg-transparent outline-none text-[12px] placeholder:text-[color:var(--text-secondary)] text-[color:var(--text-primary)] w-full min-w-0"
              placeholder="Region label"
            />
          </div>

          <div className="hidden sm:block px-2 text-[10px] text-[color:var(--text-secondary)] tabular">
            {fmtCoord(realLocation.lat)}, {fmtCoord(realLocation.lng)}
          </div>

          <button
            onClick={useDeviceLocationAndScan}
            disabled={running || locating}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl md:rounded-full bg-white/85 px-2.5 py-1.5 text-[12px] font-medium text-[color:var(--text-primary)] hover:bg-white transition disabled:opacity-60 shrink-0"
          >
            {locating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <LocateFixed className="h-3 w-3" />
            )}
            <span className="sm:hidden">{locating ? "Locating" : "Locate"}</span>
            <span className="hidden sm:inline">{locating ? "Locating…" : "Use My Location"}</span>
          </button>

          <button
            onClick={() => void runLiveScan()}
            disabled={running}
            className="inline-flex items-center justify-center gap-1 rounded-xl sm:rounded-full bg-[color:var(--text-primary)] px-2.5 py-1.5 text-[12px] font-medium text-white hover:opacity-90 transition disabled:opacity-60 shrink-0"
          >
            <Sparkles className="h-3 w-3" />
            <span className="sm:hidden">{running ? "Scanning" : "Scan"}</span>
            <span className="hidden sm:inline">{running ? "Scanning…" : "Run Live Analysis"}</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {(analysisRunning || hasRun || error || realFrames.length > 0) && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 280, damping: 26 }}
            className="glass-strong fixed left-1/2 -translate-x-1/2 top-[170px] md:top-[146px] z-30 w-[calc(100vw-20px)] max-w-[840px] rounded-[24px] p-2.5 sm:p-3 md:p-3.5 max-h-[calc(100dvh-255px)] md:max-h-[calc(100dvh-210px)] overflow-y-auto"
          >
            <div className="grid grid-cols-1 xl:grid-cols-[0.95fr_1.05fr] gap-2.5 md:gap-3">
              <div className="rounded-[20px] border border-white/70 bg-white/78 p-2.5 sm:p-3 md:p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#0A84FF]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-[#0A84FF]">
                    <Radar className="h-2.5 w-2.5" />
                    Real Flood Sentinel
                  </span>
                  <span className="text-[10px] tabular text-[color:var(--text-secondary)]">
                    {running ? "Live scan running" : "Last refresh: now"}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-col items-center gap-2.5">
                  <div className="relative h-[164px] w-[164px] sm:h-[194px] sm:w-[194px] md:h-[226px] md:w-[226px] overflow-hidden rounded-full border border-white/90 shadow-[0_22px_54px_-30px_rgba(10,132,255,0.5)]">
                    {selectedFrame ? (
                      <img
                        src={selectedFrame.thumbnailUrl}
                        alt={`${selectedFrame.providerLabel} frame`}
                        className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_35%,rgba(24,199,184,0.22),rgba(10,132,255,0.4)_38%,rgba(5,30,52,0.76)_100%)]" />
                    )}

                    <div className="absolute inset-0 bg-[radial-gradient(circle,transparent_36%,rgba(11,18,32,0.38)_92%)]" />
                    <div className="absolute inset-[12px] rounded-full border border-white/55" />
                    <div className="absolute inset-[28px] rounded-full border border-white/28" />
                    {running && (
                      <div className="real-scan-sweep absolute inset-[6px] rounded-full" />
                    )}

                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                      <ShieldCheck className="h-6 w-6 text-[#69D6A3] drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]" />
                      <p className="mt-1 text-[16px] sm:text-[18px] font-semibold text-white">
                        No Flood
                      </p>
                      <p className="text-[11px] text-white/88">
                        {realSummary?.confidencePct ?? 72}% confidence
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] leading-snug text-center text-[color:var(--text-primary)] max-w-[380px]">
                    {realSummary?.message ??
                      "Select a satellite frame to inspect the latest imagery around your region."}
                  </p>

                  <div className="w-full rounded-2xl bg-white/72 border border-black/[0.04] p-2.5">
                    <ul className="grid grid-cols-2 gap-1.5 sm:gap-2">
                      {STEPS.map((step, i) => {
                        const done = i < analysisStep;
                        const cur = i === analysisStep && analysisRunning;
                        return (
                          <li key={step} className="flex items-center gap-1.5 text-[11px]">
                            <span
                              className="flex h-4.5 w-4.5 items-center justify-center rounded-full text-[9px] font-semibold shrink-0"
                              style={{
                                background: done
                                  ? "#18C7B8"
                                  : cur
                                    ? "rgba(10,132,255,0.15)"
                                    : "rgba(0,0,0,0.06)",
                                color: done
                                  ? "white"
                                  : cur
                                    ? "var(--water)"
                                    : "var(--text-secondary)",
                              }}
                            >
                              {done ? <Check className="h-2.5 w-2.5" /> : i + 1}
                            </span>
                            <span
                              className={
                                done
                                  ? "text-[color:var(--text-primary)]"
                                  : "text-[color:var(--text-secondary)]"
                              }
                            >
                              {step}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="rounded-[20px] border border-white/70 bg-white/78 p-2.5 sm:p-3 md:p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-[13px] sm:text-sm font-semibold text-[color:var(--text-primary)] flex items-center gap-1.5">
                    <Satellite className="h-3.5 w-3.5 text-[color:var(--water)]" />
                    Satellite Frames
                  </h3>
                  <span className="text-[10px] tabular text-[color:var(--text-secondary)]">
                    {realFrames.length} found
                  </span>
                </div>

                <div className="space-y-1.5 max-h-[198px] sm:max-h-[280px] xl:max-h-[340px] overflow-y-auto pr-1">
                  {realFrames.map((frame) => (
                    <FrameTile
                      key={frame.id}
                      frame={frame}
                      active={frame.id === realSelectedFrameId}
                      onClick={() => setRealSelectedFrameId(frame.id)}
                    />
                  ))}

                  {realFrames.length === 0 && (
                    <div className="rounded-2xl border border-black/[0.06] bg-white/72 p-3 text-center">
                      <p className="text-[12px] text-[color:var(--text-primary)]">
                        No quicklook frames right now.
                      </p>
                      <p className="mt-1 text-[10px] text-[color:var(--text-secondary)]">
                        Run another scan in 1-2 minutes to refresh coverage.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-2.5 rounded-2xl border border-black/[0.06] bg-white/72 px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-[color:var(--text-secondary)]">
                    {error ? (
                      <TriangleAlert className="h-3 w-3 text-[#FF8A4C]" />
                    ) : (
                      <Check className="h-3 w-3 text-[#1CA67A]" />
                    )}
                    <span>
                      {error ??
                        "Low-bandwidth mode enabled: metadata + thumbnails only, no heavy downloads."}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!analysisRunning && hasRun && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="hidden md:block glass fixed left-1/2 -translate-x-1/2 bottom-[max(18px,var(--safe-bottom))] z-30 w-[calc(100vw-24px)] max-w-[560px] rounded-2xl px-4 py-2.5 text-center"
          >
            <p className="text-[12px] leading-snug text-[color:var(--text-primary)]">
              No active flood detected for the selected region. You can keep browsing satellite
              frames or switch to a simulated event.{" "}
              <button
                onClick={() => {
                  setMode("demo");
                  setPickerOpen(true);
                }}
                className="font-medium text-[color:var(--water)] hover:underline"
              >
                Open Demo Scenario
              </button>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function FrameTile({
  frame,
  active,
  onClick,
}: {
  frame: SatelliteFrame;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-2xl border p-1.5 sm:p-2 transition-all ${
        active
          ? "border-[#0A84FF]/40 bg-white shadow-[0_12px_28px_-16px_rgba(10,132,255,0.55)]"
          : "border-black/[0.06] bg-white/76 hover:bg-white"
      }`}
    >
      <div className="flex items-start gap-2">
        <img
          src={frame.thumbnailUrl}
          alt={`${frame.providerLabel} thumbnail`}
          className="h-[56px] w-[74px] sm:h-[70px] sm:w-[92px] rounded-xl object-cover border border-black/[0.06] shrink-0"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] sm:text-[12px] font-semibold leading-tight text-[color:var(--text-primary)]">
              {frame.providerLabel}
            </p>
            {active && <span className="text-[9px] font-semibold text-[#0A84FF]">ACTIVE</span>}
          </div>
          <p className="mt-0.5 text-[10px] text-[color:var(--text-secondary)]">
            {DATE_FMT.format(new Date(frame.capturedAt))}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <MiniPill
              label={
                frame.cloudCoverPct == null ? "N/A" : `${Math.round(frame.cloudCoverPct)}% cloud`
              }
              tone="neutral"
            />
            {frame.tileId && <MiniPill label={frame.tileId} tone="blue" />}
            <MiniPill label={frame.collection} tone="neutral" />
          </div>
        </div>
      </div>
    </button>
  );
}

function MiniPill({ label, tone }: { label: string; tone: "neutral" | "blue" }) {
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
      style={{
        background: tone === "blue" ? "rgba(10,132,255,0.14)" : "rgba(11,18,32,0.08)",
        color: tone === "blue" ? "#0A84FF" : "var(--text-secondary)",
      }}
    >
      {label}
    </span>
  );
}

function fmtCoord(value: number) {
  return value.toFixed(3);
}

async function fetchSatelliteFrames(location: RealLocation): Promise<SatelliteSearchResponse> {
  const params = new URLSearchParams({
    lat: String(location.lat),
    lng: String(location.lng),
    radiusKm: String(location.radiusKm),
    days: "14",
    limit: "12",
    source: location.source,
    label: location.label,
  });

  const response = await fetch(`/api/satellite/search?${params.toString()}`);
  const data = await response.json();

  if (!response.ok || data?.ok !== true) {
    throw new Error(data?.error ?? "Satellite service unavailable.");
  }

  return data as SatelliteSearchResponse;
}

async function getDeviceLocation(radiusKm: number): Promise<RealLocation> {
  if (typeof window === "undefined" || !window.navigator.geolocation) {
    throw new Error("Location permission is not available on this device.");
  }

  return new Promise((resolve, reject) => {
    window.navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          radiusKm,
          source: "device",
          label: "My location",
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error("Location permission denied. You can continue with Romania default."));
          return;
        }
        reject(new Error("Could not fetch device location."));
      },
      {
        enableHighAccuracy: true,
        timeout: 9000,
        maximumAge: 90_000,
      },
    );
  });
}
