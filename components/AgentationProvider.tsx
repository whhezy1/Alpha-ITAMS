"use client";

import dynamic from "next/dynamic";

// Dev-only annotation overlay, lazy-loaded so its code is never downloaded
// by production visitors (the dynamic chunk only loads when rendered).
const Agentation = dynamic(
  () => import("agentation").then((m) => m.Agentation),
  { ssr: false },
);

export function AgentationProvider() {
  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  return <Agentation />;
}
