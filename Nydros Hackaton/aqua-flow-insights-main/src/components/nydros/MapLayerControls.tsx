import { useState, type ComponentType } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers3, Droplets, Building2, Route, Landmark, MoveRight, ArrowDownToLine, Info } from "lucide-react";
import { useNydros, type LayerKey } from "@/lib/nydros-store";

const items: { key: LayerKey; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { key: "flood", label: "Flood Risk", icon: Droplets },
  { key: "rivers", label: "Rivers", icon: Route },
  { key: "buildings", label: "Infrastructure", icon: Building2 },
  { key: "gates", label: "Smart Gates", icon: Landmark },
  { key: "flow", label: "River Flow", icon: MoveRight },
  { key: "recharge", label: "Recharge", icon: ArrowDownToLine },
  { key: "credits", label: "Credits", icon: Info },
];

export default function MapLayerControls() {
  const [open, setOpen] = useState(false);
  const { visibleLayers, toggleLayer } = useNydros();

  return (
    <div className="fixed left-[max(12px,var(--safe-left))] top-[calc(var(--safe-top)+118px)] md:left-5 md:top-auto md:bottom-[126px] z-40">
      <button
        onClick={() => setOpen(!open)}
        className={`relative z-20 flex h-12 w-12 items-center justify-center rounded-full border border-white/50 transition-all ${open ? "bg-[color:var(--text-primary)] text-white shadow-[0_12px_28px_-10px_rgba(11,18,32,0.55)]" : "glass-pill text-[color:var(--text-primary)] hover:scale-[1.05] active:scale-[0.96]"}`}
        aria-label="Layers"
        aria-expanded={open}
      >
        <Layers3 className="h-5 w-5" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="glass-strong absolute left-0 top-[58px] md:top-auto md:bottom-[58px] z-10 w-[min(272px,calc(100vw-24px))] max-h-[58vh] overflow-y-auto rounded-3xl p-2.5 outline outline-1 outline-black/5"
          >
            <div className="px-3 py-1.5 text-center">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-secondary)]">Map Layers</span>
            </div>
            <div className="mt-1 flex flex-col gap-1">
              {items.map((it) => {
                const on = visibleLayers[it.key];
                const Icon = it.icon;

                return (
                  <button
                    key={it.key}
                    onClick={() => toggleLayer(it.key)}
                    className="group relative flex items-center justify-between overflow-hidden rounded-2xl px-3 py-2.5 text-sm font-medium transition-all"
                  >
                    <div
                      className={`absolute inset-0 transition-opacity duration-200 ${on ? "opacity-100 bg-white shadow-sm border border-black/[0.04]" : "opacity-0 group-hover:opacity-100 bg-black/[0.03]"}`}
                    />

                    <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-all ${on ? "bg-[#0A84FF]/12 text-[#0A84FF]" : "bg-black/[0.04] text-[color:var(--text-secondary)]"}`}>
                        <Icon className="h-[15px] w-[15px]" />
                      </div>
                      <span className={`truncate text-[13px] transition-colors ${on ? "font-semibold text-[color:var(--text-primary)]" : "text-[color:var(--text-secondary)]"}`}>
                        {it.label}
                      </span>
                    </div>

                    <div className="relative z-10 ml-2 h-5 w-9 shrink-0 rounded-full transition-colors" style={{ backgroundColor: on ? "#0A84FF" : "rgba(0,0,0,0.12)" }}>
                      <div className={`absolute top-[2px] h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-300 ${on ? "translate-x-[18px]" : "translate-x-[2px]"}`} />
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
