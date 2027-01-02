/* next/dynamic stand-in: code-split panels still render. */
import { lazy, Suspense, type ComponentType } from "react";

export default function dynamic(loader: () => Promise<any>) {
  const Loaded = lazy(async () => {
    const mod = await loader();
    return { default: (typeof mod === "function" ? mod : mod.default) as ComponentType<any> };
  });
  return function Dynamic(props: Record<string, unknown>) {
    return <Suspense fallback={null}><Loaded {...props} /></Suspense>;
  };
}
