import type { Metadata } from "next";
import RedeemExperience from "@/components/console/RedeemExperience";

export const metadata: Metadata = {
  title: "Redeem a key · InferencePort AI Developer Console",
  description: "Verify an InferencePort API key and view its name, budget and expiry.",
  robots: { index: false, follow: false },
};

/* Standalone redeem page. The backend verifies each key and returns its metadata. */
export default function RedeemPage() {
  return <RedeemExperience />;
}
