"use client";

import { useEffect, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { navigateConsole } from "./ContextSwitcher";
import styles from "./GettingStarted.module.css";

interface Props { session: Session; supabase: SupabaseClient; apiBase: string; inferred: boolean; balance?: number; }
export default function GettingStarted({ session, supabase, apiBase, inferred, balance }: Props) {
  const metadata = session.user.user_metadata;
  const [keyStatus, setKeyStatus] = useState<{ owner: string; created: boolean } | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const owner = apiBase + ":" + session.access_token;
  const created = metadata.console_first_key === true || (keyStatus?.owner === owner && keyStatus.created);
  const explored = metadata.console_models_explored === true;
  const used = metadata.console_first_inference === true || inferred;
  // Existing promotional or earned credits also satisfy this step; no purchase is required.
  const funded = metadata.console_first_credits === true || (balance !== undefined && balance > 0) || used;
  useEffect(() => {
    if (metadata.console_getting_started_hidden === true || metadata.console_first_key === true) return;
    const controller = new AbortController();
    void fetch(apiBase + "/v1/lightning-api-keys", { headers: { Authorization: "Bearer " + session.access_token }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const result = await response.json();
        if (!controller.signal.aborted && Array.isArray(result.items)) setKeyStatus({ owner, created: result.items.length > 0 });
      }).catch(() => {});
    return () => controller.abort();
  }, [apiBase, session.access_token, owner, metadata.console_first_key, metadata.console_getting_started_hidden]);
  useEffect(() => {
    if (hidden || metadata.console_getting_started_hidden === true) return;
    const patch: Record<string, boolean> = {};
    if (created && metadata.console_first_key !== true) patch.console_first_key = true;
    if (funded && metadata.console_first_credits !== true) patch.console_first_credits = true;
    if (used && metadata.console_first_inference !== true) patch.console_first_inference = true;
    if (Object.keys(patch).length) void supabase.auth.updateUser({ data: patch }).catch(() => {});
  }, [created, used, funded, hidden, metadata.console_first_credits, metadata.console_first_key, metadata.console_first_inference, metadata.console_getting_started_hidden, supabase]);
  async function dismiss() {
    if (busy) return;
    setBusy(true); setError(false);
    try {
      const result = await supabase.auth.updateUser({ data: { console_getting_started_hidden: true } });
      if (result.error) throw result.error;
      setHidden(true);
    } catch { setError(true); } finally { setBusy(false); }
  }
  if (hidden || metadata.console_getting_started_hidden === true) return null;
  const tasks = [
    { label: "Create your InferencePort account", done: true, tab: "" },
    { label: "Create your first API key", done: created, tab: "api-key" },
    { label: "Explore the model catalog", done: explored, tab: "models" },
    { label: "Add or claim API credits", done: funded, tab: "billing" },
    { label: "Make your first inference request", done: used, tab: "playground" },
  ];
  const completed = tasks.filter((task) => task.done).length;
  return <section className={styles.section} aria-label="Getting started">
    <header className={styles.header}><div><h3>Getting started</h3><p>{completed === tasks.length ? "You're all set to build with InferencePort." : "A few steps to get up and running."}</p></div><button type="button" className="text-btn" disabled={busy} onClick={() => void dismiss()}>{completed === tasks.length ? "Done" : "Dismiss"}</button></header>
    <div className={styles.progressRow}><progress value={completed} max={tasks.length} aria-label="Getting started progress" /><span>{completed} of {tasks.length} completed</span></div>
    <div className={styles.tasks}>{tasks.map((task) => <div className={styles.task} key={task.label}>
      <span className={task.done ? styles.checked : styles.pending} aria-label={task.done ? "Completed" : "Not completed"}>{task.done ? "✓" : ""}</span>
      <span className={task.done ? styles.done : undefined}>{task.label}</span>
      {!task.done && <button type="button" className="text-btn" aria-label={task.label} onClick={() => navigateConsole(task.tab)}>Start <span aria-hidden="true">→</span></button>}
    </div>)}</div>
    {error && <p role="alert">Couldn't save dismissal. Please try again.</p>}
  </section>;
}
