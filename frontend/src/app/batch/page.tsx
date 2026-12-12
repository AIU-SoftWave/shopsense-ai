import type { Metadata } from "next";

import { BatchView } from "@/components/batch-view";

export const metadata: Metadata = {
  title: "Batch CSV scoring",
};

export default function BatchPage() {
  return <BatchView />;
}
