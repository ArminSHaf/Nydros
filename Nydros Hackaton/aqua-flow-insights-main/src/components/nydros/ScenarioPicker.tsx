import { AnimatePresence, motion } from "framer-motion";
import { useNydros } from "@/lib/nydros-store";
import { X, ArrowRight, CloudRain, Droplets, TrendingDown } from "lucide-react";

const cards = [
  {
    id: "galati" as const,
    tag: "Romania · 2024",
    title: "Storm Boris",
    subtitle: "Galați",
    blurb: "Heavy rainfall, rural flooding and canal diversion simulation.",
    metrics: [
      { icon: CloudRain, value: "150" },
      { icon: Droplets, value: "504k" },
      { icon: TrendingDown, value: "11.4%" },
    ],
    heroImage: "/storms/boris-card.jpg",
    heroAlt: "Storm Boris satellite cloud structure",
    gradient: "linear-gradient(135deg, rgba(10,132,255,0.20), rgba(24,199,184,0.18))",
  },
  {
    id: "valencia" as const,
    tag: "Spain · 2024",
    title: "Valencia Floods",
    subtitle: "Urban catchment",
    blurb: "Urban flood pressure, river overflow and recharge routing.",
    metrics: [
      { icon: CloudRain, value: "210" },
      { icon: Droplets, value: "1.15M" },
      { icon: TrendingDown, value: "9.8%" },
    ],
    heroImage: "/storms/valencia-card.jpg",
    heroAlt: "Valencia flood extent from satellite imagery",
    gradient: "linear-gradient(135deg, rgba(255,90,95,0.18), rgba(10,132,255,0.20))",
  },
];

export default function ScenarioPicker() {
  const { pickerOpen, setPickerOpen, openScenario, scenarioId, setMode } = useNydros();

  return (
    <AnimatePresence>
      {pickerOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6"
          style={{ background: "rgba(11,18,32,0.32)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
        >
          <motion.div
            initial={{ y: 30, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 30, scale: 0.96, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="glass-strong relative w-full max-w-[920px] rounded-t-[28px] md:rounded-[28px] max-h-[92vh] max-h-[92dvh] md:max-h-[88vh] overflow-hidden"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-black/5 bg-[color:var(--glass-light-strong)] px-5 pt-[max(16px,var(--safe-top))] pb-4 md:px-7 md:pt-6 md:pb-5">
              <div>
                <h2 className="text-xl md:text-3xl font-semibold tracking-tight text-[color:var(--text-primary)]">Choose a flood scenario</h2>
                <p className="mt-1 text-[13px] md:text-sm text-[color:var(--text-secondary)]">Two real-world events. Same engine. Different geography.</p>
              </div>
              {scenarioId && (
                <button
                  onClick={() => setPickerOpen(false)}
                  className="rounded-full p-2 hover:bg-black/[0.06] transition-colors"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="overflow-y-auto px-5 pb-[calc(var(--safe-bottom)+16px)] pt-4 md:px-7 md:pb-7 md:pt-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cards.map((c, idx) => (
                  <motion.button
                    key={c.id}
                    onClick={() => { setMode("demo"); openScenario(c.id); }}
                    initial={{ opacity: 0, y: 16, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: idx * 0.07, duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.992 }}
                    className="group relative overflow-hidden rounded-3xl text-left p-4 md:p-6 bg-white border border-black/5 hover:border-black/10 transition-all duration-300 shadow-[0_4px_20px_-8px_rgba(11,18,32,0.15)] hover:shadow-[0_12px_40px_-12px_rgba(11,18,32,0.25)]"
                    style={{ background: c.gradient }}
                  >
                    <div className="flex items-center justify-start gap-2">
                      <span className="text-[11px] uppercase tracking-widest font-medium text-[color:var(--text-secondary)]">{c.tag}</span>
                    </div>

                    <div className="relative mt-2.5 overflow-hidden rounded-2xl border border-white/55 shadow-[0_10px_30px_-16px_rgba(11,18,32,0.5)]">
                      <img
                        src={c.heroImage}
                        alt={c.heroAlt}
                        loading="lazy"
                        className="h-28 sm:h-32 md:h-44 w-full object-cover transition-transform duration-500 group-hover:scale-[1.045]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-black/10" />
                    </div>

                    <div className="mt-3">
                      <h3 className="text-xl md:text-2xl font-semibold tracking-tight text-[color:var(--text-primary)]">{c.title}</h3>
                      <p className="text-sm text-[color:var(--text-secondary)]">{c.subtitle}</p>
                    </div>

                    <p className="mt-2 text-[13px] md:text-sm leading-snug text-[color:var(--text-primary)]/80 max-w-[36ch]">{c.blurb}</p>

                    <div className="mt-3.5 grid grid-cols-3 gap-2">
                      {c.metrics.map((m) => (
                        <div key={`${c.id}-${m.value}`} className="rounded-full bg-white/78 px-2 py-1.5 md:px-2.5 md:py-1.5 shadow-[0_1px_4px_rgba(11,18,32,0.08)]">
                          <div className="flex items-center justify-center gap-1.5 text-[color:var(--text-primary)]">
                            <m.icon className="h-3.5 w-3.5 opacity-75" />
                            <span className="text-[13px] md:text-[14px] font-semibold tabular">{m.value}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <motion.div
                      className="mt-4 md:mt-5"
                      initial={{ opacity: 0.85 }}
                      whileHover={{ opacity: 1 }}
                    >
                      <div className="relative inline-flex w-[96%] items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[color:var(--text-primary)] px-4 py-3 text-[16px] font-medium text-white shadow-[0_10px_24px_-10px_rgba(11,18,32,0.58)] md:w-[94%]">
                        <motion.span
                          aria-hidden
                          className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                          animate={{ x: ["0%", "320%"] }}
                          transition={{ duration: 1.45, repeat: Infinity, repeatDelay: 1.2, ease: "linear" }}
                        />
                        <span className="relative">Open scenario</span>
                        <ArrowRight className="relative h-4.5 w-4.5" />
                      </div>
                    </motion.div>
                  </motion.button>
                ))}
              </div>

              <p className="mt-5 text-center text-[11px] text-[color:var(--text-secondary)]">
                Nydros does not stop the flood. It reduces the peak and banks part of the excess water.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
