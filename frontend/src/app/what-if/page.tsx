import type { Metadata } from "next";

import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = {
  title: "What-If simulator",
};

export default function WhatIfPage() {
  return (
    <PlaceholderView
      eyebrow="Bonus task 2"
      title="What-If simulator"
      description="Interactively change session features and compare the original versus modified predictions from the real ML pipeline."
      issue="Issue #9"
      features={[
        "POST /api/what-if endpoint that scores a baseline and a modified session",
        "Three one-click preset scenarios (bounce reduction, high-value discovery, peak-season returning visitor)",
        "Interactive sliders and dropdowns for key session features",
        "Side-by-side probability gauges, delta badge, and cluster shift indicator",
        "Visible non-causation disclaimer",
      ]}
    />
  );
}
