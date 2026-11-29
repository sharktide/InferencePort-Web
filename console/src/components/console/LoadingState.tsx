import ui from "./LoadingState.module.css";

export default function LoadingState({ label = "Loading workspace", compact = false }: { label?: string; compact?: boolean }) {
  return <div className={`${ui.loading} ${compact ? ui.compact : ""}`} role="status" aria-live="polite">
    <span className={ui.spinner} aria-hidden="true"/><span>{label}</span>
  </div>;
}
