import type { Metadata } from "next";
import YearInReviewExperience from "@/components/console/YearInReviewExperience";

export const metadata: Metadata = {
  title: "InferencePort 2026 · Year in Review",
  description: "Look back at your 2026 on InferencePort: your top model, busiest month, longest streak, and your 2026 type.",
};

/* Standalone full-page recap. Linked from the Overview banner; deliberately not a console sidebar tab. */
export default function YearInReviewPage() {
  return <YearInReviewExperience />;
}
