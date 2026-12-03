"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { registerOAuthClient, registrationPayload, type OAuthClientType, type OAuthRegistration } from "../../../../lib/oauthRegistration";
import styles from "./Panel.module.css";
import ui from "./AuthorizedAppsPanel.module.css";

export default function OAuthRegistrationModal({ config, onClose }: { config: any; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [name, setName] = useState("");
  const [redirects, setRedirects] = useState("");
  const [clientType, setClientType] = useState<OAuthClientType>("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<OAuthRegistration | null>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || result) return;
    setError("");
    pending.current = true;
    setBusy(true);
    try {
      const payload = registrationPayload(name, redirects, clientType);
      setResult(await registerOAuthClient(config?.supabase, payload));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registration failed.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function copy(label: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); }
    catch { setCopied("Copy unavailable. Select the value and copy it manually."); }
  }
  return (
    <dialog ref={dialog} className={ui.registrationDialog} aria-labelledby="oauth-registration-title"
      onCancel={event => { event.preventDefault(); if (!pending.current && !result) onClose(); }}>
      <h2 id="oauth-registration-title">{result ? "OAuth application registered" : "Register an OAuth application"}</h2>
      {result ? (
        <div className={ui.registrationForm}>
          <p className={styles.muted}>Use these credentials in your OAuth integration. Registration does not grant access to any account.</p>
          <label className={ui.registrationField}>Client ID
            <input readOnly value={result.client_id} onFocus={e => e.currentTarget.select()} />
          </label>
          <button className="ghost" type="button" onClick={() => copy("Client ID copied", result.client_id)}>Copy client ID</button>
          {result.client_secret && <>
            <p className={styles.oauthWarning}>Save your client secret now. It is shown only once. Keep it on your server, never in browser or mobile code.</p>
            <label className={ui.registrationField}>Client secret
              <input readOnly value={result.client_secret} autoComplete="off" onFocus={e => e.currentTarget.select()} />
            </label>
            <button className="ghost" type="button" onClick={() => copy("Client secret copied", result.client_secret!)}>Copy client secret</button>
          </>}
          <p role="status" className={styles.tiny}>{copied}</p>
          <p className={styles.muted}>Use authorization code flow with PKCE (S256). Apps appear in Authorized Applications only after a user approves access.</p>
          <a href="https://supabase.com/docs/guides/auth/oauth-server/oauth-flows" target="_blank" rel="noopener noreferrer">OAuth integration guide</a>
          <div className={ui.registrationActions}><button type="button" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form onSubmit={submit} className={ui.registrationForm}>
          <p className={styles.muted}>Create OAuth credentials to integrate Sign in with InferencePort into your application.</p>
          <label className={ui.registrationField}>Application name
            <input required maxLength={100} value={name} onChange={e => setName(e.target.value)} disabled={busy} placeholder="My application" />
          </label>
          <label className={ui.registrationField}>Client type
            <select value={clientType} onChange={e => setClientType(e.target.value as OAuthClientType)} disabled={busy}>
              <option value="public">Public — browser, desktop or mobile</option>
              <option value="confidential">Confidential — server-side application</option>
            </select>
          </label>
          <p className={styles.tiny}>{clientType === "public" ? "No client secret. Use PKCE." : "A client secret will be issued once. Store it securely on your server; use PKCE and HTTP Basic client authentication."}</p>
          <label className={ui.registrationField}>Redirect URIs
            <textarea required rows={3} placeholder="https://example.com/oauth/callback" value={redirects} onChange={e => setRedirects(e.target.value)} disabled={busy} />
          </label>
          <p className={styles.tiny}>One exact URI per line (up to 10). HTTPS or local HTTP for development.</p>
          {error && <p role="alert" className={styles.oauthWarning}>{error}</p>}
          <div className={ui.registrationActions}>
            <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" disabled={busy}>{busy ? "Registering…" : "Register application"}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
