import { createRoot } from "react-dom/client";
import ConsoleLayout from "../../src/components/console/ConsoleLayout";
import { ModalProvider } from "../../src/components/Modal";

createRoot(document.getElementById("root")!).render(
  <ModalProvider>
    <ConsoleLayout />
  </ModalProvider>,
);
