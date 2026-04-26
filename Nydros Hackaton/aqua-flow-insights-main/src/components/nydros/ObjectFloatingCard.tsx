import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useNydros } from "@/lib/nydros-store";
import { fmtCompact } from "@/lib/scenarios";

export default function ObjectFloatingCard() {
  const { selected, setSelected, scenario } = useNydros();
  if (!scenario) return null;

  let title = "";
  let body: React.ReactNode = null;

  if (selected?.kind === "gate") {
    const g = scenario.gates.find((x) => x.id === selected.id);
    if (g) {
      title = g.name;
      body = (
        <Rows rows={[
          ["Recommended opening", `${g.opening}%`],
          ["Estimated flow", `${g.flow.toFixed(1)} m³/s`],
          ["Contribution", `${fmtCompact(g.contributionM3)} m³ banked`],
          ["Status", g.status],
        ]} />
      );
    }
  } else if (selected?.kind === "recharge") {
    const r = scenario.recharge.find((x) => x.id === selected.id);
    if (r) {
      const estimatedWRC = Math.round(r.capacityM3 * (r.estimatedPct / 100));
      const batteryLevel = r.estimatedPct < 40 ? "▮▯▯" : r.estimatedPct < 80 ? "▮▮▯" : "▮▮▮";
      title = r.name;
      body = (
        <Rows rows={[
          ["Estimated capacity", `${r.estimatedPct}%`],
          ["Estimated credits", `${fmtCompact(estimatedWRC)} WRC`],
          ["Battery", batteryLevel],
          ["Status", r.status],
        ]} />
      );
    }
  } else if (selected?.kind === "flood") {
    title = "Flood Cell";
    body = (
      <Rows rows={[
        ["Estimated runoff", `${fmtCompact(scenario.runoffM3)} m³`],
        ["Divertible", `${fmtCompact(scenario.divertibleM3)} m³`],
        ["Risk", "High"],
        ["Depth", "Variable"],
      ]} />
    );
  } else if (selected?.kind === "flow") {
    const losses = scenario.divertibleM3 - scenario.bankedWaterM3;
    title = "Diversion Route";
    body = (
      <Rows rows={[
        ["Active gates", String(scenario.gates.length)],
        ["Estimated routed", `${fmtCompact(scenario.bankedWaterM3)} m³`],
        ["Losses", `${fmtCompact(losses)} m³`],
        ["Recharge efficiency", "70%"],
      ]} />
    );
  }

  return (
    <AnimatePresence>
      {selected && (
        <>
          {/* Mobile / tablet: bottom sheet */}
          <motion.div
            key="sheet-mobile"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="lg:hidden glass-strong fixed left-3 right-3 bottom-[100px] z-30 rounded-3xl p-4"
          >
            <Header title={title} onClose={() => setSelected(null)} />
            {body}
            <Note />
          </motion.div>

          {/* Desktop: floating card top-left */}
          <motion.div
            key="card-desktop"
            initial={{ y: 12, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 12, opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="hidden lg:block glass-strong fixed left-5 top-[100px] z-30 w-[320px] rounded-3xl p-4"
          >
            <Header title={title} onClose={() => setSelected(null)} />
            {body}
            <Note />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function Header({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between mb-3">
      <h3 className="text-base font-semibold tracking-tight text-[color:var(--text-primary)]">{title}</h3>
      <button onClick={onClose} className="rounded-full p-1.5 -m-1 hover:bg-black/[0.06]"><X className="h-4 w-4" /></button>
    </div>
  );
}
function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <div className="divide-y divide-black/5">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between py-2 text-sm">
          <span className="text-[color:var(--text-secondary)]">{k}</span>
          <span className="font-medium tabular text-[color:var(--text-primary)]">{v}</span>
        </div>
      ))}
    </div>
  );
}
function Note() {
  return (
    <p className="mt-3 text-[11px] leading-snug text-[color:var(--text-secondary)]">
      Estimated, simulated values. Verification pending.
    </p>
  );
}
