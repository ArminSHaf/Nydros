import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LockOpen, Pause, Play } from "lucide-react";
import { useNydros } from "@/lib/nydros-store";

export default function BottomTimeIsland() {
  const { scenario, progress, setProgress, isPlaying, setPlaying } = useNydros();
  const trackRef = useRef<HTMLDivElement>(null);
  const [hovering, setHovering] = useState<number | null>(null);

  const events = scenario?.timeline ?? [];

  const peak = events.find((e) => e.kind === "peak");
  const gates = events.find((e) => e.kind === "gates");

  // Magnetic snap when releasing near a marker
  function setFromX(clientX: number) {
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let p = (clientX - r.left) / r.width;
    p = Math.max(0, Math.min(1, p));
    setProgress(p);
  }
  function snap(p: number) {
    const SNAP = 0.025;
    let best = p;
    for (const e of events) if (Math.abs(e.t - p) < SNAP) best = e.t;
    setProgress(best);
  }

  function onPointerDown(e: React.PointerEvent) {
    setPlaying(false);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setFromX(e.clientX);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (e.buttons & 1) setFromX(e.clientX);
  }
  function onPointerUp(_e: React.PointerEvent) {
    snap(progress);
  }

  // Keep cursor reactive to scenario changes
  useEffect(() => {
    if (!scenario) setProgress(0);
  }, [scenario, setProgress]);

  if (!scenario) return null;

  const totalSeconds = 22 * 60; // 22 simulated minutes
  const currentMinutes = Math.floor((progress * totalSeconds) / 60);
  const currentSeconds = Math.floor((progress * totalSeconds) % 60);
  const ts = `${String(currentMinutes).padStart(2, "0")}:${String(currentSeconds).padStart(2, "0")}`;

  const activeEvent = [...events].reverse().find((e) => progress >= e.t);
  const gatesLive = gates
    ? Math.abs(progress - gates.t) < 0.12 || (progress > gates.t && progress < gates.t + 0.12)
    : false;

  return (
    <motion.div
      initial={{ y: 80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.15, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="fixed bottom-[max(18px,var(--safe-bottom))] md:bottom-5 left-0 right-0 z-30 flex justify-center px-3 pointer-events-none"
    >
      <div
        className="glass-pill pointer-events-auto flex h-[72px] md:h-[84px] w-[94vw] md:w-[70vw] max-w-[1100px] items-center gap-3 md:gap-4 rounded-full px-3 md:px-5"
        style={
          gatesLive
            ? {
                boxShadow:
                  "var(--shadow-pill), 0 0 0 2px rgba(10,132,255,0.14), 0 0 36px rgba(24,199,184,0.24)",
              }
            : undefined
        }
      >
        {/* Play */}
        <button
          onClick={() => setPlaying(!isPlaying)}
          className="flex h-10 w-10 md:h-11 md:w-11 shrink-0 items-center justify-center rounded-full bg-[color:var(--text-primary)] text-white shadow-[0_6px_18px_-6px_rgba(11,18,32,0.45)] hover:scale-[1.05] active:scale-[0.97] transition-transform"
          aria-label={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>

        {/* Slider area */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between mb-1.5 gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="relative min-w-0 flex-1 h-4 overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={activeEvent?.id ?? "ready"}
                    initial={{ y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -10, opacity: 0 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 text-[11px] font-medium text-[color:var(--text-secondary)] truncate"
                  >
                    {activeEvent?.label ?? "Ready"}
                  </motion.span>
                </AnimatePresence>
              </div>

              <AnimatePresence>
                {activeEvent?.kind === "gates" && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.9, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.9, y: 6 }}
                    transition={{ duration: 0.24 }}
                    className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#0A84FF]/12 px-2 py-0.5 text-[10px] font-semibold text-[#0A84FF]"
                  >
                    <LockOpen className="h-3 w-3" />
                    Gates Open
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <span className="text-[11px] tabular text-[color:var(--text-secondary)] shrink-0">
              {ts} / 22:00
            </span>
          </div>

          <div
            ref={trackRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="relative h-7 cursor-pointer touch-none select-none"
          >
            {/* base line */}
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-1 rounded-full bg-black/[0.08]" />
            {/* progress */}
            <div
              className="absolute left-0 top-1/2 -translate-y-1/2 h-1 rounded-full bg-gradient-to-r from-[#0A84FF] to-[#18C7B8]"
              style={{ width: `${progress * 100}%` }}
            />
            <AnimatePresence>
              {gatesLive && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0.18, 0.65, 0.18] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: "easeInOut" }}
                  className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 h-3 rounded-full bg-gradient-to-r from-[#0A84FF]/30 to-[#18C7B8]/35 blur-[4px]"
                  style={{ width: `${Math.max(progress * 100, 3)}%` }}
                />
              )}
            </AnimatePresence>

            {/* event markers */}
            {events.map((e) => {
              const isPeak = e.kind === "peak";
              const isGates = e.kind === "gates";
              const passed = progress >= e.t;
              const energised = isGates && gatesLive;
              return (
                <div
                  key={e.id}
                  className="absolute top-1/2 -translate-y-1/2"
                  style={{ left: `${e.t * 100}%` }}
                  onMouseEnter={() => setHovering(events.indexOf(e))}
                  onMouseLeave={() => setHovering(null)}
                >
                  <motion.div
                    className="rounded-full -translate-x-1/2 transition-all"
                    animate={energised ? { scale: [1, 1.28, 1] } : { scale: 1 }}
                    transition={
                      energised
                        ? { duration: 0.85, repeat: Infinity, ease: "easeInOut" }
                        : { duration: 0.2 }
                    }
                    style={{
                      width: isPeak ? 12 : isGates ? 10 : 6,
                      height: isPeak ? 12 : isGates ? 10 : 6,
                      background: isPeak
                        ? passed
                          ? "#FF5A5F"
                          : "#FFB020"
                        : isGates
                          ? passed
                            ? "#18C7B8"
                            : "#0A84FF"
                          : passed
                            ? "#0A84FF"
                            : "rgba(11,18,32,0.25)",
                      boxShadow: isPeak
                        ? "0 0 0 4px rgba(255,90,95,0.15)"
                        : energised
                          ? "0 0 0 6px rgba(24,199,184,0.18)"
                          : undefined,
                    }}
                  />
                  {hovering === events.indexOf(e) && (
                    <div className="absolute bottom-[160%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[color:var(--text-primary)] px-2 py-1 text-[10px] font-medium text-white shadow-md">
                      {e.label}
                    </div>
                  )}
                </div>
              );
            })}

            {/* thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-5 w-5 rounded-full bg-white shadow-[0_4px_10px_rgba(11,18,32,0.25)] border border-black/10"
              style={{ left: `${progress * 100}%` }}
            />
          </div>
        </div>

        {/* Peak hint (desktop) */}
        {peak && (
          <div className="hidden md:flex shrink-0 flex-col items-end leading-tight">
            <span className="text-[10px] uppercase tracking-wider text-[color:var(--text-secondary)]">
              Peak
            </span>
            <span className="text-[12px] font-semibold tabular text-[color:var(--coral)]">
              −{scenario.peakReductionPct.toFixed(1)}%
            </span>
          </div>
        )}

        {gates && (
          <div className="hidden lg:flex shrink-0 flex-col items-end leading-tight">
            <span className="text-[10px] uppercase tracking-wider text-[color:var(--text-secondary)]">
              Gates
            </span>
            <span
              className="text-[12px] font-semibold tabular"
              style={{ color: progress >= gates.t ? "#1CA67A" : "var(--text-secondary)" }}
            >
              {progress >= gates.t ? "Open" : "Standby"}
            </span>
          </div>
        )}
      </div>
    </motion.div>
  );
}
