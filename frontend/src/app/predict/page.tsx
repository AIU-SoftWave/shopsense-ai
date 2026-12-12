import type { Metadata } from "next";

import { PredictorView } from "@/components/predictor-view";

export const metadata: Metadata = {
  title: "Live session predictor",
};

export default function PredictPage() {
  return <PredictorView />;
}
