import { createFileRoute } from "@tanstack/react-router";
import AppShell from "@/components/nydros/AppShell";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Nydros — Water, understood." },
      { name: "description", content: "Cinematic flood and water-banking map. Reduce the peak. Bank the excess." },
      { property: "og:title", content: "Nydros — Water, understood." },
      { property: "og:description", content: "A map-first product for flood mitigation and water banking." },
    ],
  }),
});

function Index() {
  return <AppShell />;
}
