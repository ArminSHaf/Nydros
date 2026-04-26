import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Satellite, Loader2 } from "lucide-react";
import { useNydros } from "@/lib/nydros-store";

export default function ValenciaFloodAlert() {
  const { mode, scenarioId, setPipelineStatus, setPredictionGeojson } = useNydros();
  const [backendLogs, setBackendLogs] = useState<string[]>([]);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [hasTriggered, setHasTriggered] = useState(false);
  const [phase, setPhase] = useState<'waiting' | 'fetching' | 'predicting' | 'processing' | 'alert'>('waiting');
  const [pipelineComplete, setPipelineComplete] = useState(false);

  const isValencia = mode === "demo" && scenarioId === "valencia";

  // Run the loading sequence when Valencia scenario is opened
  useEffect(() => {
    if (!isValencia) {
      setHasTriggered(false);
      setPhase('waiting');
      setLoadingError(null);
      setPipelineComplete(false);
      return;
    }

    if (hasTriggered) return;
    setHasTriggered(true);
    setBackendLogs([]);
    setLoadingError(null);
    setPipelineComplete(false);
    setPhase('fetching');
    setPredictionGeojson(null);

    setPipelineStatus("running");
    const runPipeline = async () => {
      try {
        const res = await fetch("/api/run-valencia-pipeline");
        const json = await res.json();
        const logsText = typeof json.logs === "string" ? json.logs : "";
        setBackendLogs(logsText.split(/\r?\n/).filter(Boolean));
        if (json.geojson) {
          setPredictionGeojson(json.geojson);
        }
        setPipelineComplete(true);
        setPipelineStatus("done");
      } catch (error) {
        setLoadingError(String(error));
        setBackendLogs((prev) => [...prev, `ERROR: ${String(error)}`]);
        setPipelineStatus("idle");
      }
    };

    runPipeline();
  }, [isValencia, hasTriggered, setPipelineStatus]);

  // Phase transitions
  useEffect(() => {
    let timer: number | undefined;

    if (phase === 'fetching') {
      timer = window.setTimeout(() => setPhase('predicting'), 1500);
    } else if (phase === 'predicting') {
      timer = window.setTimeout(() => setPhase('processing'), 1700);
    } else if (phase === 'processing' && pipelineComplete) {
      timer = window.setTimeout(() => setPhase('alert'), 1200);
    }

    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [phase, pipelineComplete]);

  if (!isValencia) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="loading"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -20 }}
        transition={{ duration: 0.4 }}
        className="fixed top-[72px] md:top-[80px] left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-20px)] max-w-[540px]"
      >
        <div className="glass-strong rounded-2xl p-4 border border-white/60">
          <div className="flex items-center gap-2 mb-3">
            <Satellite className="h-4 w-4 text-[#0A84FF] animate-pulse" />
            <span className="text-[13px] font-semibold text-[color:var(--text-primary)]">
              {phase === 'alert' ? "Flood detected" : phase === 'fetching' ? "Fetching satellite imagery" : phase === 'predicting' ? "Predicting flood risk" : "Processing data"}
            </span>
          </div>
          <div className="max-h-[280px] overflow-auto rounded-xl border border-slate-200/70 bg-slate-950/5 p-3 text-[12px] leading-snug text-slate-900">
            {phase === 'alert' ? (
              <div className="text-red-600 font-semibold">
                🔴 High flood probability detected<br />
                Recommended gate activations sent to operator — awaiting confirmation.
              </div>
            ) : loadingError ? (
              <div className="text-red-600">{loadingError}</div>
            ) : (
              <div className="flex items-center gap-2 text-[12px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {phase === 'fetching'
                    ? 'Fetching the image from satellite…'
                    : phase === 'predicting'
                    ? 'Predicting flood risk…'
                    : 'Processing the data…'}
                </span>
              </div>
            )}
            {loadingError && (
              <div className="mt-3 text-red-600 text-[11px]">
                Failed to run backend prediction. Check the server logs.
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
