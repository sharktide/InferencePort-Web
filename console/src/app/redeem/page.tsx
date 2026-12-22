import type { Metadata } from "next";
import RedeemExperience from "@/components/console/RedeemExperience";

export const metadata: Metadata = {
  title: "Redeem a key · InferencePort AI Developer Console",
  description: "Unseal a Base58-encoded InferencePort API key and reveal its budget, expiry and name.",
  robots: { index: false, follow: false },
};

/* Standalone golden-ticket page. It decodes codes entirely in the browser. */
export default function RedeemPage() {
  return <RedeemExperience />;
}
