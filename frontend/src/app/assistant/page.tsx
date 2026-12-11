import type { Metadata } from "next";

import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = {
  title: "AI assistant",
};

export default function AssistantPage() {
  return (
    <PlaceholderView
      eyebrow="Bonus task 1"
      title="Grounded AI assistant"
      description="Ask natural-language questions answered from the real dataset statistics, cluster profiles, and model metrics."
      issue="Issue #10"
      features={[
        "POST /api/chat endpoint grounded in the exported JSON artifacts",
        "Gemini API integration with a strict grounding system prompt",
        "Deterministic fallback when no API key is configured",
        "Chat drawer with message history and source badges",
        "Clickable suggested analytical questions",
      ]}
    />
  );
}
