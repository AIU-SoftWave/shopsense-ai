import type { Metadata } from "next";

import { WhatIfView } from "@/components/what-if-view";

export const metadata: Metadata = {
  title: "What-If simulator",
};

export default function WhatIfPage() {
  return <WhatIfView />;
}
