import type { Metadata } from "next";

import { SegmentsView } from "@/components/segments-view";

export const metadata: Metadata = {
  title: "Visitor segments",
};

export default function SegmentsPage() {
  return <SegmentsView />;
}
