import { NydrosProvider } from "@/lib/nydros-store";
import OpenStreetMapView from "@/components/nydros/OpenStreetMapView";
import TopGlassBar from "@/components/nydros/TopGlassBar";
import BottomTimeIsland from "@/components/nydros/BottomTimeIsland";
import ScenarioPicker from "@/components/nydros/ScenarioPicker";
import MapLayerControls from "@/components/nydros/MapLayerControls";
import ObjectFloatingCard from "@/components/nydros/ObjectFloatingCard";
import RealAnalysisOverlay from "@/components/nydros/RealAnalysisOverlay";
import GalatiFloodAlert from "@/components/nydros/GalatiFloodAlert";
import ValenciaFloodAlert from "@/components/nydros/ValenciaFloodAlert";

export default function AppShell() {
  return (
    <NydrosProvider>
      <div className="relative h-screen h-[100svh] h-[100dvh] w-screen overflow-hidden bg-[color:var(--background)]">
        <OpenStreetMapView />

        {/* Subtle white scrims to lift the floating UI above the satellite */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-white/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-32 bg-gradient-to-t from-white/35 to-transparent" />

        <TopGlassBar />
        <RealAnalysisOverlay />
        <ObjectFloatingCard />
        <MapLayerControls />
        <BottomTimeIsland />
        <ScenarioPicker />
        <GalatiFloodAlert />
        <ValenciaFloodAlert />

        {/* Discreet imagery credit */}
        <div className="pointer-events-none absolute bottom-1 right-2 z-20 text-[9px] font-medium tracking-wide text-[color:var(--text-secondary)]/75">
          Imagery © Google Satellite · Labels © OSM, CARTO
        </div>
      </div>
    </NydrosProvider>
  );
}
