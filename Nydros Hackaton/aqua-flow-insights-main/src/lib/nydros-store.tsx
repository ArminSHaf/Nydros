// Centralized Nydros app state — Zustand-free, plain React via context provider.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { scenarios, type ScenarioId, type ScenarioData } from "./scenarios";
import type { RealLocation, SatelliteFrame, SatelliteSearchSummary } from "./satellite-types";

export type Mode = "real" | "demo";
export type LayerKey = "flood" | "buildings" | "rivers" | "gates" | "flow" | "recharge" | "credits";

export interface SelectedObject {
  kind: "gate" | "recharge" | "flood" | "flow";
  id: string;
}

interface NydrosState {
  mode: Mode;
  setMode: (m: Mode) => void;

  pickerOpen: boolean;
  setPickerOpen: (b: boolean) => void;

  scenarioId: ScenarioId | null;
  scenario: ScenarioData | null;
  openScenario: (id: ScenarioId) => void;

  progress: number; // 0..1 timeline
  setProgress: (p: number) => void;
  isPlaying: boolean;
  setPlaying: (b: boolean) => void;

  selected: SelectedObject | null;
  setSelected: (s: SelectedObject | null) => void;

  visibleLayers: Record<LayerKey, boolean>;
  toggleLayer: (k: LayerKey) => void;

  // derived live metrics
  savedWater: number;
  bankedWRC: number;
  peakReduction: number;
  confidence: number;

  analysisRunning: boolean;
  analysisStep: number;
  startAnalysis: () => Promise<void>;

  pipelineStatus: "idle" | "running" | "done";
  setPipelineStatus: (s: "idle" | "running" | "done") => void;
  predictionGeojson: any | null;
  setPredictionGeojson: (data: any | null) => void;

  realLocation: RealLocation;
  setRealLocation: (loc: RealLocation) => void;
  realFrames: SatelliteFrame[];
  setRealFrames: (frames: SatelliteFrame[]) => void;
  realSelectedFrameId: string | null;
  setRealSelectedFrameId: (id: string | null) => void;
  realSelectedFrame: SatelliteFrame | null;
  realSummary: SatelliteSearchSummary | null;
  setRealSummary: (summary: SatelliteSearchSummary | null) => void;
}

const Ctx = createContext<NydrosState | null>(null);

export function NydrosProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("demo");
  const [pickerOpen, setPickerOpen] = useState(true);
  const [scenarioId, setScenarioId] = useState<ScenarioId | null>("galati"); // Default to galati
  const [progress, setProgress] = useState(0);
  const [isPlaying, setPlaying] = useState(false);
  const [selected, setSelected] = useState<SelectedObject | null>(null);
  const [visibleLayers, setVisibleLayers] = useState<Record<LayerKey, boolean>>({
    flood: true,
    buildings: true,
    rivers: true,
    gates: true,
    flow: true,
    recharge: true,
    credits: true,
  });
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);

  const [pipelineStatus, setPipelineStatus] = useState<"idle" | "running" | "done">("idle");
  const [predictionGeojson, setPredictionGeojson] = useState<any | null>(null);

  const [realLocation, setRealLocation] = useState<RealLocation>({
    lat: 45.9432,
    lng: 24.9668,
    radiusKm: 45,
    label: "Romania",
    source: "default",
  });
  const [realFrames, setRealFrames] = useState<SatelliteFrame[]>([]);
  const [realSelectedFrameId, setRealSelectedFrameId] = useState<string | null>(null);
  const [realSummary, setRealSummary] = useState<SatelliteSearchSummary | null>(null);

  const scenario = scenarioId ? scenarios[scenarioId] : null;

  // Playback loop
  const raf = useRef<number | null>(null);
  const last = useRef<number>(0);
  useEffect(() => {
    if (!isPlaying) return;
    const tick = (t: number) => {
      if (!last.current) last.current = t;
      const dt = (t - last.current) / 1000;
      last.current = t;
      setProgress((p) => {
        const next = p + dt / 22; // ~22s full timeline
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      last.current = 0;
    };
  }, [isPlaying]);

  // Derived metrics that grow with timeline
  const derived = useMemo(() => {
    if (!scenario) return { savedWater: 0, bankedWRC: 0, peakReduction: 0, confidence: 0 };
    // Banking starts ~0.6 (gates open) and reaches full at 0.95.
    const bankT = Math.max(0, Math.min(1, (progress - 0.55) / 0.4));
    const eased = bankT * bankT * (3 - 2 * bankT); // smoothstep
    const banked = scenario.bankedWaterM3 * eased;
    const saved = banked; // saved == banked in this model
    const peak = scenario.peakReductionPct * eased;
    const conf = Math.round(scenario.confidence * Math.min(1, 0.4 + progress * 0.7));
    return { savedWater: saved, bankedWRC: banked, peakReduction: peak, confidence: conf };
  }, [scenario, progress]);

  const openScenario = (id: ScenarioId) => {
    setScenarioId(id);
    setProgress(0);
    setPlaying(false);
    setSelected(null);
    setPickerOpen(false);
  };

  const toggleLayer = (k: LayerKey) => setVisibleLayers((s) => ({ ...s, [k]: !s[k] }));

  const startAnalysis = () => {
    setAnalysisRunning(true);
    setAnalysisStep(0);
    return new Promise<void>((resolve) => {
      let step = 0;
      const tick = () => {
        step += 1;
        setAnalysisStep(step);
        if (step < 6) {
          setTimeout(tick, 700 + Math.random() * 400);
          return;
        }
        setTimeout(() => {
          setAnalysisRunning(false);
          resolve();
        }, 800);
      };
      setTimeout(tick, 600);
    });
  };

  const realSelectedFrame = useMemo(
    () => realFrames.find((f) => f.id === realSelectedFrameId) ?? null,
    [realFrames, realSelectedFrameId],
  );

  const value: NydrosState = {
    mode,
    setMode,
    pickerOpen,
    setPickerOpen,
    scenarioId,
    scenario,
    openScenario,
    progress,
    setProgress,
    isPlaying,
    setPlaying,
    selected,
    setSelected,
    visibleLayers,
    toggleLayer,
    ...derived,
    analysisRunning,
    analysisStep,
    startAnalysis,
    realLocation,
    setRealLocation,
    realFrames,
    setRealFrames,
    realSelectedFrameId,
    setRealSelectedFrameId,
    realSelectedFrame,
    realSummary,
    setRealSummary,
    pipelineStatus,
    setPipelineStatus,
    predictionGeojson,
    setPredictionGeojson,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNydros() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNydros must be used inside NydrosProvider");
  return ctx;
}
