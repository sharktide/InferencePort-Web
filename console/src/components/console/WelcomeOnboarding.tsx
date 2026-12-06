"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { eligibleForWelcome, ONBOARDING_KEY } from "../../lib/onboarding";
import styles from "./WelcomeOnboarding.module.css";

const paths = [
  { title: "Integrate AI into my application", description: "Use one API to access models from leading AI labs.", items: [["api-key", "Create an API key", "Authenticate your first API request."], ["models", "Find a model", "Compare capabilities and pricing."], ["gen-api", "Integration guide", "Learn how to make a request."]] },
  { title: "Explore AI models", description: "Experiment with text, images, audio and more.", items: [["models", "Discover models", "Browse the model catalog."], ["playground", "Open Playground", "Try models in an interactive workspace."]] },
  { title: "Build and deploy AI agents", description: "Configure managed agents without managing servers.", items: [["agents", "Create an agent", "Explore managed agent configuration."]] },
  { title: "Explore AI infrastructure", description: "Deploy models, store assets and secure applications.", items: [["deploy", "Model deployments", "Explore on-demand deployments."], ["buckets", "Buckets", "Manage your application assets."], ["shield", "AI Shield", "Explore application security."]] },
];

interface Props {
  session: Session;
  supabase: SupabaseClient;
  navigate: (tab: string) => void;
  activeTab: string;
}

export default function WelcomeOnboarding({ session, supabase, navigate, activeTab }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const dismissed = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const key = ONBOARDING_KEY + ":" + session.user.id;

  useEffect(() => {
    if (dismissed.current || activeTab !== "overview") return;
    if (!eligibleForWelcome(session.user.created_at, session.user.user_metadata)) return;
    try { if (sessionStorage.getItem(key)) return; } catch { /* storage can be unavailable */ }
    setOpen(true);
  }, [session.user.created_at, session.user.user_metadata, activeTab, key]);

  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, [open]);

  async function finish(tab?: string) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== session.user.id) return;
      const result = await supabase.auth.updateUser({ data: { [ONBOARDING_KEY]: true } });
      if (result.error) throw result.error;
    } catch {
      setError(true);
      return;
    } finally {
      setBusy(false);
    }
    leave(tab);
  }

  function leave(tab?: string) {
    dismissed.current = true;
    try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ }
    setOpen(false);
    if (tab) navigate(tab);
  }

  function replay() {
    setStep(0);
    setChoice(0);
    setError(false);
    setOpen(true);
  }

  return <>
    {activeTab === "settings" && <button type="button" className={styles.replay} onClick={replay}>Welcome guide</button>}
    {open && <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} onCancel={(event) => { event.preventDefault(); if (!busy) void finish(); }}>
      <header className={styles.header}>
        <span className={styles.brand}><svg viewBox="170 30 320 565" fill="#fcd704" aria-hidden="true"><path d="M320 45h145L352 233h121L183 580l105-252H183z" /></svg> InferencePort</span>
        <span>Step {step + 1} of 3</span>
      </header>
      <div className={styles.progress} aria-hidden="true">{[0, 1, 2].map((index) => <span key={index} className={index <= step ? styles.filled : ""} />)}</div>
      <div className={styles.content} key={step}>
        {step === 0 ? <>
          <div className={styles.art} aria-hidden="true"><svg viewBox="0 0 320 130"><g fill="none" stroke="currentColor">{[0,1,2,3].map((n) => <ellipse key={n} cx="160" cy="65" rx={48+n*23} ry={18+n*12} opacity={0.55-n*0.1} transform="rotate(-12 160 65)" />)}</g><svg x="130" y="17" width="60" height="96" viewBox="170 30 320 565" fill="#fcd704"><path d="M320 45h145L352 233h121L183 580l105-252H183z" /></svg></svg></div>
          <h2 id={title}>Welcome to InferencePort.</h2>
          <p>Build, deploy and scale AI applications with models and infrastructure in one unified platform.</p>
        </> : step === 1 ? <>
          <h2 id={title}>What brings you to InferencePort?</h2>
          <p>Choose how you would like to get started.</p>
          <div className={styles.choices} role="group" aria-label="Your goal">{paths.map((path, index) => <button type="button" key={path.title} aria-pressed={choice === index} onClick={() => setChoice(index)} className={styles.choice}><span><strong>{path.title}</strong><small>{path.description}</small></span><span aria-hidden="true">{choice === index ? "✓" : "○"}</span></button>)}</div>
        </> : <>
          <h2 id={title}>You're ready to build.</h2>
          <p>Start with any of these tools in your personal workspace.</p>
          <div className={styles.choices}>{paths[choice].items.map(([tab, label, description]) => <button type="button" key={tab} disabled={busy} className={styles.choice} onClick={() => void finish(tab)}><span><strong>{label}</strong><small>{description}</small></span><span aria-hidden="true">→</span></button>)}</div>
        </>}
      </div>
      {error && <div role="alert" className={styles.error}>Could not save your preference. <button className="text-btn" type="button" onClick={() => leave()}>Continue for this session</button></div>}
      <footer className={styles.footer}>
        <button className="text-btn" type="button" disabled={busy} onClick={() => void finish()}>Skip for now</button>
        <div>{step > 0 && <button className="ghost" type="button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
        <button type="button" disabled={busy} onClick={() => step < 2 ? setStep(step + 1) : void finish("overview")}>{busy ? "Saving…" : step === 0 ? "Get started" : step === 1 ? "Continue" : "Open console"} <span aria-hidden="true">→</span></button></div>
      </footer>
    </dialog>}
  </>;
}
