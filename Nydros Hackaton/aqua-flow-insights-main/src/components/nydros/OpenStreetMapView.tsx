import { useEffect, useRef } from "react";
import maplibregl, { Map as MLMap } from "maplibre-gl";
import { useNydros } from "@/lib/nydros-store";
import type { ScenarioData } from "@/lib/scenarios";

// IMPORTANT: Tile servers must support CORS for MapLibre GL (WebGL canvas).
// Google/ESRI tiles silently fail because they lack Access-Control-Allow-Origin.
// Using OpenFreeMap + OSM as reliable CORS-friendly basemap.
const OSM_TILES = [
  "https://a.tile.openstreetmap.org/{z}/{x}/{y}.png",
  "https://b.tile.openstreetmap.org/{z}/{x}/{y}.png",
  "https://c.tile.openstreetmap.org/{z}/{x}/{y}.png",
];


const REAL_POINTS: [number, number][] = [
  [9.998, 44.012],
  [10.017, 44.002],
  [9.985, 43.995],
];
const REAL_ROUTE: [number, number][] = [
  [9.985, 43.995],
  [10.001, 44.003],
  [10.017, 44.002],
];

// Premium satellite + soft labels style.
// - Satellite: ESRI World Imagery (free, attribution required but rendered as discreet credit)
// - Labels: CARTO Voyager labels-only raster (clean, Apple-Maps-like typography)
const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    basemap: {
      type: "raster",
      tiles: OSM_TILES,
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
      maxzoom: 19,
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#4a90e2" } }, // Blue background to show if tiles don't load
    {
      id: "basemap",
      type: "raster",
      source: "basemap",
      paint: {
        "raster-saturation": -0.04,
        "raster-contrast": 0.06,
        "raster-opacity": 1,
      },
    },
  ],
};

function polygonFeature(
  coords: [number, number][],
  props: Record<string, unknown> = {},
): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: props,
    geometry: { type: "Polygon", coordinates: [coords] },
  };
}
function lineFeature(
  coords: [number, number][],
  props: Record<string, unknown> = {},
): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: props,
    geometry: { type: "LineString", coordinates: coords },
  };
}
function pointFeature(
  lng: number,
  lat: number,
  props: Record<string, unknown> = {},
): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: props,
    geometry: { type: "Point", coordinates: [lng, lat] },
  };
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

export default function OpenStreetMapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const initialized = useRef(false);

  const {
    mode,
    scenario,
    progress,
    visibleLayers,
    setSelected,
    analysisRunning,
    realLocation,
    realSelectedFrame,
    pipelineStatus,
    predictionGeojson,
  } = useNydros();

  // Init map once
  useEffect(() => {
    if (initialized.current || !containerRef.current) {
      if (!containerRef.current) console.warn("OpenStreetMapView: container ref is not ready");
      return;
    }
    initialized.current = true;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [25, 46], // Center on Romania instead of Italy
      zoom: 7, // Higher zoom to show more detail
      pitch: 0, // Start with no pitch for better tile loading
      bearing: 0,
      attributionControl: false,
      hash: false,
      maxPitch: 75,
    });
    mapRef.current = map;
    const container = containerRef.current;

    map.on("error", (e) => {
      console.error("OpenStreetMapView: map error", e);
    });
    map.on("styledata", (e) => {
    });
    map.on("data", (e) => {
    });
    map.on("idle", (e) => {
    });
    map.on("load", () => {
      // ---- empty sources we will populate per scenario ----
      map.addSource("buildings", { type: "geojson", data: emptyFC() });
      map.addSource("river", { type: "geojson", data: emptyFC() });
      map.addSource("canals", { type: "geojson", data: emptyFC() });
      map.addSource("flood", { type: "geojson", data: emptyFC() });
      map.addSource("flood-edge", { type: "geojson", data: emptyFC() });
      map.addSource("gates", { type: "geojson", data: emptyFC() });
      map.addSource("flow", { type: "geojson", data: emptyFC() });
      map.addSource("recharge", { type: "geojson", data: emptyFC() });
      map.addSource("real-status", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: REAL_POINTS.map(([lng, lat]) => pointFeature(lng, lat)),
        },
      });
      map.addSource("real-route", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [lineFeature(REAL_ROUTE)],
        },
      });
      map.addSource("real-frame", { type: "geojson", data: emptyFC() });
      map.addSource("prediction-flood", { type: "geojson", data: emptyFC() });
      map.addSource("prediction-line", { type: "geojson", data: emptyFC() });

      // Flood polygon (water volume — soft gradient via opacity ramp)
      map.addLayer({
        id: "flood-fill",
        type: "fill",
        source: "flood",
        paint: {
          "fill-color": [
            "interpolate",
            ["linear"],
            ["get", "depth"],
            0,
            "#7DB8FF",
            0.5,
            "#3E8BFF",
            1,
            "#004AAD",
          ],
          "fill-opacity": ["interpolate", ["linear"], ["get", "depth"], 0, 0.18, 1, 0.55],
        },
      });
      map.addLayer({
        id: "flood-outline",
        type: "line",
        source: "flood-edge",
        paint: {
          "line-color": ["case", ["==", ["get", "risk"], "high"], "#FF5A5F", "#0A84FF"],
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 14, 2.2],
          "line-opacity": 0.85,
          "line-blur": 0.4,
        },
      });

      // Prediction flood (Real data overlay)
      map.addLayer({
        id: "prediction-flood-fill",
        type: "fill",
        source: "prediction-flood",
        layout: { visibility: "none" },
        paint: {
          "fill-color": "rgba(220, 38, 38, 0.55)",
          "fill-opacity": 0.6,
          "fill-antialias": true,
        },
      });
      map.addLayer({
        id: "prediction-flood-outline",
        type: "line",
        source: "prediction-flood",
        layout: { visibility: "none" },
        paint: {
          "line-color": "rgba(220, 38, 38, 0.95)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 14, 4.5],
          "line-opacity": 0.95,
          "line-blur": 0.3,
        },
      });

      map.addLayer({
        id: "prediction-line",
        type: "line",
        source: "prediction-line",
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#dc2626",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 10, 14, 20],
          "line-opacity": 0.95,
          "line-blur": 0.8,
        },
      });

      // Gates
      map.addLayer({
        id: "gates-halo",
        type: "circle",
        source: "gates",
        paint: {
          "circle-color": ["case", ["==", ["get", "state"], "active"], "#21C37A", "#FFB020"],
          "circle-opacity": ["case", ["==", ["get", "state"], "closed"], 0, 0.2],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 8, 14, 18],
          "circle-blur": 0.5,
        },
      });
      map.addLayer({
        id: "gates-dot",
        type: "circle",
        source: "gates",
        paint: {
          "circle-color": ["case", ["==", ["get", "state"], "active"], "#21C37A", ["==", ["get", "state"], "recommended"], "#FFB020", "#5B6675"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 8],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": 0.9,
        },
      });

      // Recharge/gate markers are shown smaller and darker for clarity.
      map.addLayer({
        id: "recharge-fill",
        type: "circle",
        source: "recharge",
        paint: {
          "circle-color": ["case", ["get", "active"], "#14532d", "#0f5132"],
          "circle-opacity": 0.9,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 5, 14, 10],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.6,
          "circle-stroke-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "recharge-label",
        type: "symbol",
        source: "recharge",
        layout: {
          "text-field": ["concat", ["get", "battery"], "\n", ["get", "name"]],
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-offset": [0, 1.5],
          "text-anchor": "top",
          "text-size": 12,
          "text-line-height": 1.3,
          "text-allow-overlap": true,
          "icon-allow-overlap": true,
        },
        paint: {
          "text-color": "#14532d",
          "text-halo-color": "rgba(255,255,255,0.95)",
          "text-halo-width": 1.5,
        },
      });

      // Flow arrows/prediction lines
      map.addLayer({
        id: "flow-line",
        type: "line",
        source: "flow",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#DC2626",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 9],
          "line-opacity": ["case", ["get", "active"], 0.96, 0],
        },
      });

      // Real mode "no active flood" signal: calm green routing and pulsing nodes.
      map.addLayer({
        id: "real-route-line",
        type: "line",
        source: "real-route",
        layout: { "line-cap": "round", "line-join": "round", visibility: "none" },
        paint: {
          "line-color": "#21C37A",
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.5, 14, 3.4],
          "line-opacity": 0.62,
          "line-dasharray": [0.9, 1.6],
        },
      });
      map.addLayer({
        id: "real-status-halo",
        type: "circle",
        source: "real-status",
        layout: { visibility: "none" },
        paint: {
          "circle-color": "#21C37A",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 10, 14, 20],
          "circle-opacity": 0.26,
          "circle-blur": 0.45,
        },
      });
      map.addLayer({
        id: "real-status-dot",
        type: "circle",
        source: "real-status",
        layout: { visibility: "none" },
        paint: {
          "circle-color": "#21C37A",
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 2.8, 14, 5.2],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.6,
          "circle-opacity": 0.94,
        },
      });
      map.addLayer({
        id: "real-frame-fill",
        type: "fill",
        source: "real-frame",
        layout: { visibility: "none" },
        paint: {
          "fill-color": "#0A84FF",
          "fill-opacity": 0.16,
        },
      });
      map.addLayer({
        id: "real-frame-outline",
        type: "line",
        source: "real-frame",
        layout: { visibility: "none" },
        paint: {
          "line-color": "#0A84FF",
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.2, 14, 2.6],
          "line-opacity": 0.95,
          "line-dasharray": [2.2, 1.8],
        },
      });

      // Click handlers — only recharge zones are interactive
      map.on("click", "recharge-fill", (e) => {
        const f = e.features?.[0];
        if (f?.properties?.id) setSelected({ kind: "recharge", id: String(f.properties.id) });
      });

      ["recharge-fill", "recharge-label"].forEach((id) => {
        map.on("mouseenter", id, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", id, () => {
          map.getCanvas().style.cursor = "";
        });
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      initialized.current = false;
    };
  }, [setSelected]);

  // Resize map when mobile browser UI changes viewport size.
  useEffect(() => {
    const resizeMap = () => mapRef.current?.resize();

    window.addEventListener("resize", resizeMap);
    window.addEventListener("orientationchange", resizeMap);
    window.visualViewport?.addEventListener("resize", resizeMap);

    return () => {
      window.removeEventListener("resize", resizeMap);
      window.removeEventListener("orientationchange", resizeMap);
      window.visualViewport?.removeEventListener("resize", resizeMap);
    };
  }, []);

  // Fly to scenario
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "demo" || !scenario) return;
    const fly = () => {
      map.flyTo({
        center: scenario.center,
        zoom: scenario.zoom,
        pitch: 0,
        bearing: 0,
        duration: 1200,
        essential: true,
        curve: 1.5,
      });
    };
    if (map.isStyleLoaded()) fly();
    else map.once("load", fly);
  }, [mode, scenario]);

  // Load prediction GeoJSON for Galati / Valencia
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyData = (geojsonData: any) => {
      const unifiedShape = generateRoundedBoundingBox(geojsonData);
      const srcFlood = map.getSource("prediction-flood") as maplibregl.GeoJSONSource | undefined;
      if (srcFlood) srcFlood.setData(unifiedShape);
    };

    const apply = async () => {
      const isGalati = mode === "demo" && scenario?.id === "galati";
      const isValencia = mode === "demo" && scenario?.id === "valencia";
      const isActiveDemo = isGalati || isValencia;
      const isDone = pipelineStatus === "done";

      setLayerVisibility(map, "prediction-line", false);
      setLayerVisibility(map, "prediction-flood-fill", isActiveDemo && isDone);
      setLayerVisibility(map, "prediction-flood-outline", isActiveDemo && isDone);

      if (isActiveDemo && isDone) {
        if (predictionGeojson) {
          applyData(predictionGeojson);
        } else {
          try {
            const fileName = isGalati ? "galati-flood-prediction.geojson" : "valencia-flood-prediction.geojson";
            const res = await fetch(`/${fileName}?t=${Date.now()}`);
            if (res.ok) {
              const text = await res.text();
              try {
                const data = JSON.parse(text);
                if (data?.features?.length) applyData(data);
              } catch { /* not valid JSON */ }
            }
          } catch { /* file may not exist */ }
        }
      } else {
        const srcFlood = map.getSource("prediction-flood") as maplibregl.GeoJSONSource | undefined;
        if (srcFlood) srcFlood.setData(emptyFC());
      }
    };

    if (map.getSource("prediction-flood")) apply();
    else map.once("load", apply);
  }, [mode, scenario, pipelineStatus, predictionGeojson]);

  // Real mode base position follows selected real location while no frame is selected.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "real" || realSelectedFrame) return;

    const fly = () => {
      map.flyTo({
        center: [realLocation.lng, realLocation.lat],
        zoom: 8.8,
        pitch: 0,
        bearing: 0,
        duration: 1400,
        essential: true,
      });
    };

    if (map.isStyleLoaded()) fly();
    else map.once("load", fly);
  }, [mode, realLocation, realSelectedFrame]);

  // Update sources whenever scenario, progress, or layer visibility changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (!scenario) {
        clearScenarioLayers(map);
        return;
      }
      updateLayers(map, scenario, progress, visibleLayers);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [scenario, progress, visibleLayers]);

  // Selected satellite frame footprint in real mode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const src = map.getSource("real-frame") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;

      const canShow = mode === "real" && !!realSelectedFrame;
      if (!canShow || !realSelectedFrame) {
        src.setData(emptyFC());
        setLayerVisibility(map, "real-frame-fill", false);
        setLayerVisibility(map, "real-frame-outline", false);
        return;
      }

      const [west, south, east, north] = realSelectedFrame.bbox;
      const footprint = [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ] as [number, number][];

      src.setData({
        type: "FeatureCollection",
        features: [polygonFeature(footprint, { id: realSelectedFrame.id })],
      });

      setLayerVisibility(map, "real-frame-fill", true);
      setLayerVisibility(map, "real-frame-outline", true);

      map.flyTo({
        center: [realSelectedFrame.center.lng, realSelectedFrame.center.lat],
        zoom: 10.8,
        pitch: 52,
        bearing: -14,
        duration: 1300,
        essential: true,
      });
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [mode, realSelectedFrame]);

  // Show a calm green animation in Real mode when no flood scenario is active.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const showRealCalm = mode === "real" && !analysisRunning;
      setLayerVisibility(map, "real-route-line", showRealCalm);
      setLayerVisibility(map, "real-status-halo", showRealCalm);
      setLayerVisibility(map, "real-status-dot", showRealCalm);
      setLayerVisibility(map, "real-frame-fill", mode === "real" && !!realSelectedFrame);
      setLayerVisibility(map, "real-frame-outline", mode === "real" && !!realSelectedFrame);

      if (mode === "real") {
        setLayerVisibility(map, "flood-fill", false);
        setLayerVisibility(map, "flood-outline", false);
        setLayerVisibility(map, "buildings-3d", false);
        setLayerVisibility(map, "river-line", false);
        setLayerVisibility(map, "canals-line", false);
        setLayerVisibility(map, "gates-dot", false);
        setLayerVisibility(map, "gates-halo", false);
        setLayerVisibility(map, "flow-line", false);
        setLayerVisibility(map, "recharge-fill", false);
      }
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [mode, analysisRunning, realSelectedFrame]);

  // Animate the green real-mode signal to keep the "no active flood" state alive.
  useEffect(() => {
    let raf = 0;
    let lastTime = 0;

    const tick = (now: number) => {
      const map = mapRef.current;
      if (!map) return;

      // Throttle to ~30fps to avoid browser [Violation] logs during heavy rendering
      if (now - lastTime < 32) {
        raf = requestAnimationFrame(tick);
        return;
      }
      lastTime = now;

      const t = now / 1000;
      const pulse = (Math.sin(t * 2.4) + 1) / 2;

      try {
        if (map.getLayer("real-status-halo")) {
          map.setPaintProperty("real-status-halo", "circle-opacity", 0.18 + pulse * 0.24);
          map.setPaintProperty("real-status-halo", "circle-radius", 10 + pulse * 12);
        }
        if (map.getLayer("real-route-line")) {
          map.setPaintProperty("real-route-line", "line-opacity", 0.45 + pulse * 0.25);
          map.setPaintProperty("real-route-line", "line-dasharray", [0.7 + pulse * 0.5, 1.4]);
        }
      } catch {
        // During hot reload/disposal map style can be temporarily unavailable.
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0"
      style={{ minHeight: "100vh" }}
      aria-label="Nydros 3D water map"
    />
  );
}

function setLayerVisibility(map: MLMap, id: string, on: boolean) {
  try {
    if (!map.getLayer(id)) return;
    map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  } catch {
    // Layer/style might not be available briefly during map teardown.
  }
}

function clearScenarioLayers(map: MLMap) {
  const sourceIds = [
    "buildings",
    "river",
    "canals",
    "flood",
    "flood-edge",
    "gates",
    "flow",
    "recharge",
  ];
  for (const sourceId of sourceIds) {
    const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    src?.setData(emptyFC());
  }
}

function updateLayers(
  map: MLMap,
  s: ScenarioData,
  progress: number,
  layers: Record<string, boolean>,
) {
  setLayerVisibility(map, "flood-fill", layers.flood);
  setLayerVisibility(map, "flood-outline", layers.flood);
  setLayerVisibility(map, "buildings-3d", layers.buildings);
  setLayerVisibility(map, "river-line", layers.rivers);
  setLayerVisibility(map, "canals-line", layers.rivers);
  setLayerVisibility(map, "gates-dot", layers.gates);
  setLayerVisibility(map, "gates-halo", layers.gates);
  setLayerVisibility(map, "flow-line", layers.flow);
  setLayerVisibility(map, "recharge-fill", layers.recharge);
  setLayerVisibility(map, "recharge-label", layers.recharge);

  // Buildings
  const buildingsSrc = map.getSource("buildings") as maplibregl.GeoJSONSource | undefined;
  if (buildingsSrc) {
    const features: GeoJSON.Feature[] = s.buildings.map((b, i) => {
      const h = 8 + ((i * 13) % 60); // varied heights
      return polygonFeature(b, { h });
    });
    buildingsSrc.setData({ type: "FeatureCollection", features });
  }

  // River + canals
  const riverSrc = map.getSource("river") as maplibregl.GeoJSONSource | undefined;
  riverSrc?.setData({ type: "FeatureCollection", features: [lineFeature(s.river)] });
  const canalsSrc = map.getSource("canals") as maplibregl.GeoJSONSource | undefined;
  canalsSrc?.setData({ type: "FeatureCollection", features: s.canals.map((c) => lineFeature(c)) });

  // Flood — depth grows from t=0.18 to t=0.55 then slowly shrinks after gates+recharge
  // Compute scale 0..1 of flood extent
  const grow = smoothstep(0.18, 0.55, progress);
  const drain = s.id === "valencia" ? 0 : smoothstep(0.62, 1.0, progress) * 0.35;
  const extent = Math.max(0.05, grow - drain);
  const depth = extent;
  const ringScaled = scaleRing(s.flood, s.center, extent);
  const floodSrc = map.getSource("flood") as maplibregl.GeoJSONSource | undefined;
  floodSrc?.setData({
    type: "FeatureCollection",
    features: extent > 0.06 ? [polygonFeature(ringScaled, { depth })] : [],
  });
  const edgeSrc = map.getSource("flood-edge") as maplibregl.GeoJSONSource | undefined;
  edgeSrc?.setData({
    type: "FeatureCollection",
    features:
      extent > 0.06
        ? [
          {
            type: "Feature",
            properties: { risk: extent > 0.6 ? "high" : "med" },
            geometry: { type: "LineString", coordinates: ringScaled },
          },
        ]
        : [],
  });

  // Gates
  const gatesSrc = map.getSource("gates") as maplibregl.GeoJSONSource | undefined;
  gatesSrc?.setData({
    type: "FeatureCollection",
    features: s.gates.map((g) => {
      let state: "closed" | "recommended" | "active" = "closed";
      if (progress < 0.45) state = "closed";
      else if (progress < g.activatesAt) state = "recommended";
      else state = "active";
      return pointFeature(g.lng, g.lat, { id: g.id, state });
    }),
  });

  // Recharge
  const rechSrc = map.getSource("recharge") as maplibregl.GeoJSONSource | undefined;
  rechSrc?.setData({
    type: "FeatureCollection",
    features: s.recharge.map((r) => {
      const pct = progress >= r.activatesAt ? 100 : r.estimatedPct;
      const battery = pct < 40 ? "🔋 ▮▯▯" : pct < 80 ? "🔋 ▮▮▯" : "🔋 ▮▮▮";
      return pointFeature(r.lng, r.lat, {
        id: r.id,
        name: r.name,
        active: progress >= r.activatesAt,
        estimatedPct: pct,
        battery,
      });
    }),
  });

  // Flow lines: from each gate to its matching recharge zone (paired by index)
  const flowSrc = map.getSource("flow") as maplibregl.GeoJSONSource | undefined;
  const flowFeatures: GeoJSON.Feature[] = s.gates.map((g, i) => {
    const r = s.recharge[i % s.recharge.length];
    const active = progress >= Math.max(g.activatesAt, 0.6);
    const offset = 0.008;
    return {
      type: "Feature",
      properties: { active, gate: g.id, recharge: r.id },
      geometry: {
        type: "LineString",
        coordinates: [
          [g.lng + offset, g.lat],
          [r.lng + offset, r.lat],
        ],
      },
    };
  });
  flowSrc?.setData({ type: "FeatureCollection", features: flowFeatures });
}

function predictionPolygonsToLines(data: any): GeoJSON.FeatureCollection {
  if (!data?.features || data.features.length === 0) return emptyFC();

  const lineFeatures: GeoJSON.Feature[] = [];
  for (const feature of data.features) {
    const geom = feature.geometry;
    if (!geom) continue;

    const lineGeom = predictionGeometryBoundary(geom);
    if (!lineGeom) continue;

    lineFeatures.push({
      type: "Feature",
      properties: feature.properties ?? {},
      geometry: lineGeom,
    });
  }

  return { type: "FeatureCollection", features: lineFeatures };
}

function predictionGeometryBoundary(geom: GeoJSON.Geometry): GeoJSON.Geometry | null {
  if (geom.type === "Polygon") {
    const outerRing = geom.coordinates[0];
    return {
      type: "LineString",
      coordinates: outerRing,
    };
  }

  if (geom.type === "MultiPolygon") {
    const lines = geom.coordinates
      .map((poly) => poly[0])
      .filter((ring) => Array.isArray(ring) && ring.length >= 2);
    if (lines.length === 0) return null;
    return {
      type: "MultiLineString",
      coordinates: lines,
    };
  }

  if (geom.type === "LineString" || geom.type === "MultiLineString") {
    return geom;
  }

  return null;
}

function generateRoundedBoundingBox(geojson: any): GeoJSON.FeatureCollection {
  if (!geojson?.features || geojson.features.length === 0) return emptyFC();

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const extractCoords = (coords: any[]) => {
    for (const item of coords) {
      if (Array.isArray(item) && typeof item[0] === "number") {
        const [lng, lat] = item;
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      } else if (Array.isArray(item)) {
        extractCoords(item);
      }
    }
  };

  for (const f of geojson.features) {
    if (f.geometry?.coordinates) {
      extractCoords(f.geometry.coordinates);
    }
  }

  if (minLng === Infinity) return emptyFC();

  // Add padding
  const padLng = (maxLng - minLng) * 0.05;
  const padLat = (maxLat - minLat) * 0.05;

  // ensure minimum padding if the box is too narrow
  const finalPadLng = Math.max(padLng, 0.005);
  const finalPadLat = Math.max(padLat, 0.005);

  minLng -= finalPadLng;
  maxLng += finalPadLng;
  minLat -= finalPadLat;
  maxLat += finalPadLat;

  // Create a rounded rectangle
  const rLng = (maxLng - minLng) * 0.15;
  const rLat = (maxLat - minLat) * 0.15;
  const cornerSteps = 8;
  const coords: [number, number][] = [];

  const corners = [
    [maxLng - rLng, maxLat - rLat], // top right
    [minLng + rLng, maxLat - rLat], // top left
    [minLng + rLng, minLat + rLat], // bottom left
    [maxLng - rLng, minLat + rLat], // bottom right
  ];

  // Top right corner
  for (let i = 0; i <= cornerSteps; i++) {
    const a = (i / cornerSteps) * (Math.PI / 2);
    coords.push([corners[0][0] + Math.cos(a) * rLng, corners[0][1] + Math.sin(a) * rLat]);
  }
  // Top left corner
  for (let i = 0; i <= cornerSteps; i++) {
    const a = (Math.PI / 2) + (i / cornerSteps) * (Math.PI / 2);
    coords.push([corners[1][0] + Math.cos(a) * rLng, corners[1][1] + Math.sin(a) * rLat]);
  }
  // Bottom left corner
  for (let i = 0; i <= cornerSteps; i++) {
    const a = Math.PI + (i / cornerSteps) * (Math.PI / 2);
    coords.push([corners[2][0] + Math.cos(a) * rLng, corners[2][1] + Math.sin(a) * rLat]);
  }
  // Bottom right corner
  for (let i = 0; i <= cornerSteps; i++) {
    const a = (Math.PI * 1.5) + (i / cornerSteps) * (Math.PI / 2);
    coords.push([corners[3][0] + Math.cos(a) * rLng, corners[3][1] + Math.sin(a) * rLat]);
  }

  coords.push(coords[0]); // close ring

  return {
    type: "FeatureCollection",
    features: [polygonFeature(coords, { flood_km2: 15 })], // flood_km2 controls the fill color
  };
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function scaleRing(
  ring: [number, number][],
  center: [number, number],
  scale: number,
): [number, number][] {
  const [cx, cy] = center;
  return ring.map(([lng, lat]) => [cx + (lng - cx) * scale, cy + (lat - cy) * scale]);
}
