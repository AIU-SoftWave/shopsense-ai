import type { Metadata } from "next";

import { AssistantView } from "@/components/assistant-view";

export const metadata: Metadata = {
  title: "AI assistant",
};

export default function AssistantPage() {
  return <AssistantView />;
}
