"use client";

import { ModalProvider } from "@/components/Modal";
import ServiceTierStyling from "@/components/console/ServiceTierStyling";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ModalProvider>
      {children}
      <ServiceTierStyling />
    </ModalProvider>
  );
}
