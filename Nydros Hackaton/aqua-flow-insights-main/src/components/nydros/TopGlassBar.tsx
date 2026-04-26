import { motion } from "framer-motion";
import { useNydros, type Mode } from "@/lib/nydros-store";
import MetricCounter from "./MetricCounter";
import { fmtCompact, fmtPct } from "@/lib/scenarios";
import { ChevronDown } from "lucide-react";

function ModeSwitch() {
  const { mode, setMode, setPickerOpen } = useNydros();
  const opts: { v: Mode; label: string }[] = [
    { v: "real", label: "Real" },
    { v: "demo", label: "Demo" },
  ];
  return (
    <div className="relative inline-flex items-center rounded-full bg-black/[0.06] p-0.5 text-[13px]">
      {opts.map((o) => {
        const active = mode === o.v;
        return (
          <button
            key={o.v}
            onClick={() => {
              setMode(o.v);
              if (o.v === "demo") setPickerOpen(true);
            }}
            className="relative px-3.5 py-1.5 rounded-full font-medium tabular text-[color:var(--text-secondary)] transition-colors data-[active=true]:text-[color:var(--text-primary)]"
            data-active={active}
          >
            {active && (
              <motion.span
                layoutId="modeswitch-pill"
                className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgba(11,18,32,0.12)]"
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | React.ReactNode }) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">{label}</span>
      <span className="text-[13px] font-semibold tabular text-[color:var(--text-primary)]">{value}</span>
    </div>
  );
}

export default function TopGlassBar() {
  const { mode, scenario, setPickerOpen, savedWater, bankedWRC, peakReduction, confidence } = useNydros();

  return (
    <motion.header
      initial={{ y: -16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="fixed top-0 left-0 right-0 z-40 px-3 pt-3 md:px-5 md:pt-4 pointer-events-none"
    >
      <div className="glass-pill pointer-events-auto mx-auto flex h-[52px] md:h-[60px] w-full max-w-[1400px] items-center justify-between gap-3 md:gap-4 rounded-2xl px-3 md:px-4">
        {/* Left: brand */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#0A84FF] to-[#18C7B8] shadow-[0_4px_12px_-2px_rgba(10,132,255,0.5)]">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-white" fill="currentColor">
              <path d="M12 2.5c-3.5 5-6 8.4-6 11.4a6 6 0 0 0 12 0c0-3-2.5-6.4-6-11.4Z" />
            </svg>
          </div>
          <div className="hidden md:flex flex-col leading-tight">
            <span className="text-[14px] font-semibold tracking-tight text-[color:var(--text-primary)]">Nydros</span>
            <span className="text-[10px] text-[color:var(--text-secondary)]">Water, understood.</span>
          </div>
          <span className="md:hidden text-[14px] font-semibold tracking-tight text-[color:var(--text-primary)]">Nydros</span>
        </div>

        {/* Center: mode + scenario */}
        <div className="flex items-center gap-2 md:gap-2.5 min-w-0">
          <ModeSwitch />
          {mode === "demo" && scenario && (
            <button
              onClick={() => setPickerOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.08] transition-colors px-3 py-1.5 text-[13px] font-medium text-[color:var(--text-primary)] max-w-[200px]"
            >
              <span className="truncate">{scenario.name}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
            </button>
          )}
        </div>

        {/* Right: metrics (desktop) */}
        <div className="hidden xl:flex items-center gap-4 shrink-0">
          <Metric label="Saved" value={<><MetricCounter value={savedWater} format={fmtCompact} /> m³</>} />
          <span className="h-5 w-px bg-black/10" />
          <Metric label="Banked" value={<><MetricCounter value={bankedWRC} format={fmtCompact} /> WRC</>} />
          <span className="h-5 w-px bg-black/10" />
          <Metric label="Peak ↓" value={<MetricCounter value={peakReduction} format={(v) => fmtPct(v, 1)} />} />
          <span className="h-5 w-px bg-black/10" />
          <Metric label="Conf." value={<MetricCounter value={confidence} format={(v) => `${Math.round(v)}%`} />} />
        </div>

        {/* Compact metrics for md/lg */}
        <div className="hidden md:flex xl:hidden items-center gap-3 shrink-0">
          <Metric label="Banked" value={<><MetricCounter value={bankedWRC} format={fmtCompact} /> WRC</>} />
          <span className="h-5 w-px bg-black/10" />
          <Metric label="Peak ↓" value={<MetricCounter value={peakReduction} format={(v) => fmtPct(v, 1)} />} />
        </div>

        {/* Right placeholder (mobile) */}
        <div className="md:hidden w-7 shrink-0" />
      </div>

      {/* Mobile metric capsule */}
      <div className="md:hidden mt-2">
        <div className="glass mx-auto flex max-w-[1400px] gap-1.5 overflow-x-auto no-scrollbar rounded-full px-2.5 py-1.5">
          <Capsule label="Saved"  value={<><MetricCounter value={savedWater} format={fmtCompact} /> m³</>} />
          <Capsule label="Banked" value={<><MetricCounter value={bankedWRC} format={fmtCompact} /> WRC</>} />
          <Capsule label="Peak ↓" value={<MetricCounter value={peakReduction} format={(v) => fmtPct(v, 1)} />} />
          <Capsule label="Conf."  value={<MetricCounter value={confidence} format={(v) => `${Math.round(v)}%`} />} />
        </div>
      </div>
    </motion.header>
  );
}

function Capsule({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-baseline gap-1.5 rounded-full bg-white/70 px-2.5 py-1">
      <span className="text-[9px] uppercase tracking-[0.06em] text-[color:var(--text-secondary)]">{label}</span>
      <span className="text-[12px] font-semibold tabular text-[color:var(--text-primary)]">{value}</span>
    </div>
  );
}
