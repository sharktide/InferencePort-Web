"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { errorMessage } from "../playground/api";
import styles from "./Panel.module.css";
import AssetStorageSettings, { useAssetCall } from "./AssetStorageSettings";
import { useModal } from "../../Modal";
import LimitsEditor, { draftFrom, emptyDraft, parseDraft, scopeListLabel, type LimitsDraft } from "./orgs/LimitsEditor";
import { API_KEY_SCOPES, DEFAULT_API_KEY_SCOPES } from "../../../lib/orgs";

interface Props { session: any; apiBase: string; }

export default function ApiKeyPanel({ session, apiBase }: Props) {
  const modal = useModal();
  const [keys, setKeys] = useState<any[]>([]);
  const [keysOwnerToken, setKeysOwnerToken] = useState<string | undefined>(undefined);
  const [keyName, setKeyName] = useState("");
  const [keyExpiry, setKeyExpiry] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [status, setStatus] = useState("Sign in to create and manage Lightning API keys.");
  const [reveal, setReveal] = useState<{ raw: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [restrictionSupport, setRestrictionSupport] = useState<"loading" | "supported" | "unsupported" | "error">("loading");
  const [scopesSupported, setScopesSupported] = useState(false);
  const newestRefresh = useRef(0);
  const newestProbe = useRef(0);
  const activeToken = session?.access_token as string | undefined;
  const assetCall = useAssetCall(apiBase, activeToken);
  const [assetKey, setAssetKey] = useState<string | null>(null);
  const activeTokenRef = useRef(activeToken);
  activeTokenRef.current = activeToken;
  // Never display a previous account's keys, even for the render before effects run.
  const visibleKeys = keysOwnerToken === activeToken ? keys : [];
  const [createLimits, setCreateLimits] = useState<LimitsDraft>(emptyDraft);
  const [editing, setEditing] = useState<{ id: string; name: string; draft: LimitsDraft } | null>(null);

  const authH = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` });
  const fj = async (path: string, opts: RequestInit = {}) => { const r = await fetch(`${apiBase}${path}`, opts); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(errorMessage(d, `HTTP ${r.status}`)); return d; };
  const fmt = (v: string | null) => { if (!v) return "Never"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); };

  const refresh = useCallback(async () => {
    const token = activeToken;
    const seq = ++newestRefresh.current;
    if (!token) { setKeys([]); setStatus("Sign in to create and manage Lightning API keys."); return; }
    try {
      const r = await fj("/v1/lightning-api-keys", {
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      if (seq !== newestRefresh.current || token !== activeTokenRef.current) return;
      setKeys(r.items || []);
      setKeysOwnerToken(token);
      setStatus("");
    } catch (e: any) {
      if (seq === newestRefresh.current && token === activeTokenRef.current) setStatus(`Error: ${e.message}`);
    }
  }, [activeToken, apiBase]);

  const probeCapabilities = useCallback(async () => {
    const token = activeToken;
    const seq = ++newestProbe.current;
    if (!token) return setRestrictionSupport("unsupported");
    setRestrictionSupport("loading");
    setScopesSupported(false);
    try {
      // Only an explicit 404 means an older server. Network/5xx errors must
      // never quietly create an unrestricted key.
      const res = await fetch(`${apiBase}/v1/lightning-api-keys/capabilities`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(7000),
      });
      if (seq !== newestProbe.current || token !== activeTokenRef.current) return;
      if (res.status === 404) { setRestrictionSupport("unsupported"); return; }
      if (!res.ok) { setRestrictionSupport("error"); return; }
      const data = await res.json();
      const supported = data?.personalKeyRestrictions === true;
      setRestrictionSupport(supported ? "supported" : "error");
      setScopesSupported(supported && data?.keyScopes === true);
    } catch {
      if (seq === newestProbe.current && token === activeTokenRef.current) {
        setRestrictionSupport("error");
        setScopesSupported(false);
      }
    }
  }, [activeToken, apiBase]);

  useEffect(() => {
    ++newestRefresh.current;
    ++newestProbe.current;
    setKeys([]);
    setKeysOwnerToken(undefined);
    setEditing(null);
    setAssetKey(null);
    setReveal(null);
    setKeyName("");
    setKeyExpiry("");
    setCreateLimits(emptyDraft());
    setAdvancedOpen(false);
    setStatus("");
    setRestrictionSupport("loading");
    setScopesSupported(false);
    void refresh();
    void probeCapabilities();
    // Requests started for a previous token are ignored by sequence and token.
  }, [refresh, probeCapabilities]);


  const limitFields = () => (scopesSupported
    ? ["budget", "models", "modalities", "scopes"] as const
    : ["budget", "models", "modalities"] as const);

  const getLimits = (draft: LimitsDraft) => {
    const fields = [...limitFields()];
    const parsed = parseDraft(draft, fields);
    if ("error" in parsed) throw new Error(parsed.error);
    return {
      monthly_credit_limit: parsed.value.monthly_credit_limit,
      allowed_models: parsed.value.allowed_models,
      allowed_modalities: parsed.value.allowed_modalities,
      ...(scopesSupported ? { scopes: parsed.value.scopes ?? [] } : {}),
    };
  };

  const create = async () => {
    if (!session?.access_token) return void await modal.alert("Sign in first.");
    if (!keyName.trim()) return setStatus("Please enter a name.");
    setBusy(true); setStatus("Creating…");
    try {
      if (restrictionSupport === "loading" || restrictionSupport === "error") {
        throw new Error("Cannot verify key-limit support. Retry the capability check before creating a key.");
      }
      const restrictions = restrictionSupport === "supported" ? getLimits(createLimits) : {};
      const r = await fj("/v1/lightning-api-keys", {
        method: "POST", headers: authH(),
        body: JSON.stringify({ name: keyName.trim(), expiresAt: keyExpiry.trim() ? new Date(keyExpiry).toISOString() : null, ...restrictions }),
      });
      if (!r?.apiKey || !r?.rawKey) throw new Error("Could not create API key");
      setKeyName(""); setKeyExpiry(""); setCreateLimits(emptyDraft()); setAdvancedOpen(false);
      setReveal({ raw: r.rawKey, name: r.apiKey.name });
      await refresh();
      setStatus("New key created. Copy it now.");
    } catch (e: any) { setStatus(`Error: ${e.message}`); }
    finally { setBusy(false); }
  };

  const editKey = (k: any) => {
    if (editing && editing.id !== k.id) return; // Save/cancel the open editor first.
    setEditing({
      id: k.id,
      name: k.name,
      draft: draftFrom({
        monthly_credit_limit: k.monthlyCreditLimit ?? null,
        allowed_models: k.allowedModels ?? null,
        allowed_modalities: k.allowedModalities ?? null,
        scopes: Array.isArray(k.scopes) ? k.scopes : null,
      }),
    });
  };

  const saveLimits = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const updated = getLimits(editing.draft);
      const live = visibleKeys.find((k) => k.id === editing.id);
      if (!live) throw new Error("This API key is not in the current list.");
      const original = getLimits(draftFrom({
        monthly_credit_limit: live.monthlyCreditLimit ?? null,
        allowed_models: live.allowedModels ?? null,
        allowed_modalities: live.allowedModalities ?? null,
        scopes: Array.isArray(live.scopes) ? live.scopes : null,
      }));
      // PATCH only fields edited in this tab, avoiding resets of other fields.
      const changes = Object.fromEntries(
        Object.entries(updated).filter(([field, value]) =>
          JSON.stringify(value) !== JSON.stringify(original[field as keyof typeof original])),
      );
      if (Object.keys(changes).length) {
        await fj(`/v1/lightning-api-keys/${encodeURIComponent(editing.id)}`, {
          method: "PATCH", headers: authH(), body: JSON.stringify(changes),
        });
      }
      setStatus(`Saved limits for "${editing.name}".`);
      setEditing(null);
      await refresh();
    } catch (e: any) { setStatus(`Error: ${e.message}`); }
    finally { setBusy(false); }
  };

  const revoke = async (id: string) => {
    if (await modal.prompt("Type REVOKE to confirm.") !== "REVOKE") return;
    try { await fj(`/v1/lightning-api-keys/${encodeURIComponent(id)}`, { method: "DELETE", headers: authH() }); await refresh(); } catch (e: any) { setStatus(`Error: ${e.message}`); }
  };

  const scopesChanged = scopesSupported && API_KEY_SCOPES.some(
    (scope) => createLimits.scopes.includes(scope) !== DEFAULT_API_KEY_SCOPES.includes(scope),
  );
  const configuredRestrictions = restrictionSupport === "supported" &&
    Boolean(createLimits.budget.trim() || createLimits.models.trim() || createLimits.modalities.length || scopesChanged);
  const hasAdvancedSettings = Boolean(keyExpiry.trim() || configuredRestrictions);

  if (!session) return <div className={`${styles.panel} ${styles.active} ${styles.apiKeyPanel}`}><div className={`${styles.lockedOverlay} ${styles.panelLock}`}>Sign in to create and manage Lightning API keys.</div></div>;

  return (
    <div className={`${styles.panel} ${styles.active} ${styles.apiKeyPanel} ${styles.flat}`}>
      <section className={`${styles.card} ${styles.wide}`}>
        <div className={styles.heading}>Create a Lightning API key</div>
        <div className={styles.apiKeyShell}>
          <div className={`${styles.apiKeyForm} ${styles.apiKeyCompactForm}`}>
            <p className={styles.apiKeyCreateDescription}>
              Create a key for an application, server, or integration.
            </p>
            <div className={styles.apiKeyCreateFields}>
              <label>Key name
                <input type="text" maxLength={64} placeholder="e.g. Production backend"
                  value={keyName} onChange={(e) => setKeyName(e.target.value)} />
              </label>
              <div className={styles.apiKeyAdvancedSection}>
                <button type="button" className={styles.apiKeyAdvancedToggle}
                  onClick={() => setAdvancedOpen((open) => !open)}
                  aria-expanded={advancedOpen} aria-controls="personal-key-advanced">
                  <span className={styles.apiKeyAdvancedToggleMain}>
                    <span className={styles.apiKeyAdvancedTitle}>Advanced settings</span>
                    <span className={styles.apiKeyAdvancedSummary}>
                      {hasAdvancedSettings ? "Custom settings configured" : "Optional · expiration, spending, model access and capabilities"}
                    </span>
                  </span>
                  <span className={`${styles.apiKeyAdvancedChevron} ${advancedOpen ? styles.apiKeyAdvancedChevronOpen : ""}`} aria-hidden="true" />
                </button>
                {advancedOpen && (
                  <div className={styles.apiKeyAdvancedContent} id="personal-key-advanced">
                    <label>Expires (optional)
                      <input type="datetime-local" value={keyExpiry}
                        onChange={(e) => setKeyExpiry(e.target.value)} />
                    </label>
                    {restrictionSupport === "supported" ? (
                      <>
                        <p className={styles.apiKeyAdvancedHelp}>
                          Optional key-level limits and capabilities. Leave a field blank to allow all; account limits still apply.
                        </p>
                        <LimitsEditor idPrefix="personal-new-key" draft={createLimits}
                          onChange={setCreateLimits} fields={[...limitFields()]} disabled={busy} />
                      </>
                    ) : restrictionSupport === "unsupported" ? (
                      <p className={styles.apiKeyAdvancedHelp}>
                        This server does not support per-key spending or model limits yet.
                      </p>
                    ) : (
                      <div className={styles.apiKeyAdvancedHelp} role="status">
                        {restrictionSupport === "loading"
                          ? "Checking server support for key restrictions…"
                          : "Could not verify server support for key restrictions."}
                        {restrictionSupport === "error" && (
                          <button type="button" className="ghost" onClick={probeCapabilities}>Retry</button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className={styles.apiKeyCreateActions}>
                <button type="button" onClick={create}
                  disabled={busy || restrictionSupport === "loading" || restrictionSupport === "error"}>
                  {busy ? "Creating…" : "Generate API key"}
                </button>
              </div>
              {(restrictionSupport === "loading" || restrictionSupport === "error") && !advancedOpen && (
                <p className={styles.apiKeyAdvancedHelp} role="status">
                  {restrictionSupport === "loading"
                    ? "Verifying API key capabilities…"
                    : <>Unable to verify API key capabilities. <button type="button" className="ghost" onClick={probeCapabilities}>Retry</button></>}
                </p>
              )}
              {status && <p className={`${styles.muted} ${styles.tiny}`} role="status">{status}</p>}
            </div>
          </div>
          {reveal && (
            <div className={styles.apiKeyReveal}>
              <div className={styles.apiKeyRevealTitle} role="status">API key created</div>
              <p className={`${styles.muted} ${styles.tiny}`}>Copy this secret now. It is only shown once.</p>
              <pre className={styles.apiKeySecret}>{reveal.raw}</pre>
              <div className={styles.row}>
                <button onClick={async () => {
                  try { await navigator.clipboard.writeText(reveal.raw); setStatus(`Copied "${reveal.name}".`); }
                  catch { setStatus("Your browser blocked copying. Select the key above and copy it yourself before you dismiss it."); }
                }} style={{ flex: 1 }}>Copy key</button>
                <button className="ghost" onClick={() => setReveal(null)} style={{ flex: 1 }}>Dismiss</button>
              </div>
            </div>
          )}
        </div>
        <div className={styles.apiKeyListHeader}>
          <span className={styles.apiKeyListTitle}>Your API keys</span>
          <button type="button" className="ghost" onClick={refresh} disabled={busy}>Refresh</button>
        </div>
        <div className={styles.apiKeyList}>
          {visibleKeys.length === 0 ? <div className={styles.lockedOverlay} style={{ marginTop: "1rem" }}>No API keys yet.</div> : visibleKeys.map((k) => {
            const st = k.isRevoked ? { label: "Revoked", cls: styles.isRevoked } : k.isExpired ? { label: "Expired", cls: styles.isExpired } : { label: "Active", cls: styles.isActive };
            return (
              <div key={k.id} className={styles.apiKeyRow}>
                <div className={styles.apiKeyRowHead}>
                  <div className={styles.apiKeyRowTitle}><div className={styles.apiKeyName}>{k.name}</div><div className={styles.apiKeyPrefix}>{k.keyPrefix}...</div></div>
                  <div className={`${styles.apiKeyBadge} ${st.cls}`}>{st.label}</div>
                </div>
                <div className={styles.apiKeyMeta}>
                  <span>Created {fmt(k.createdAt)}</span>
                  <span>{k.expiresAt ? `Expires ${fmt(k.expiresAt)}` : "No expiration"}</span>
                </div>
                {restrictionSupport === "supported" && (
                  <details className={styles.apiKeyDetails}>
                    <summary>Usage &amp; restrictions</summary>
                    <div className={styles.apiKeyDetailsContent}>
                      <div>Spent this UTC month: <strong>{Number(k.monthSpend || 0).toLocaleString()}</strong> / {k.monthlyCreditLimit == null ? "no key limit" : `${Number(k.monthlyCreditLimit).toLocaleString()} credits`}</div>
                      <div>Allowed models: {k.allowedModels?.length ? k.allowedModels.join(", ") : "All"}</div>
                      <div>Allowed modalities: {k.allowedModalities?.length ? k.allowedModalities.join(", ") : "All"}</div>
                      <div>Capabilities: {scopeListLabel(Array.isArray(k.scopes) ? k.scopes : undefined)}</div>
                      <div>Last used: {fmt(k.lastUsedAt)}</div>
                    </div>
                  </details>
                )}
                <div className={styles.apiKeyActions}>
                  {!k.isRevoked && !k.isExpired && <button type="button" className="ghost" onClick={() => setAssetKey(k.id)}>Asset storage</button>}
                  {!k.keyPrefix?.startsWith("oauth_") && restrictionSupport === "supported" && !k.isRevoked && !k.isExpired && <button type="button" className="ghost" onClick={() => editKey(k)} disabled={busy || (editing !== null && editing.id !== k.id)}>Edit limits</button>}
                  <button type="button" className="ghost" disabled={k.isRevoked || busy} onClick={() => revoke(k.id)}>{k.isRevoked ? "Revoked" : "Revoke key"}</button>
                </div>
                {assetKey === k.id && <AssetStorageSettings key={activeToken + ":" + k.id} call={assetCall} keyId={k.id} keyName={k.name} onClose={() => setAssetKey(null)}/>}
                {restrictionSupport === "supported" && editing?.id === k.id && (
                  <div className={styles.apiKeyForm}>
                    <div className={styles.heading}>Edit restrictions — {k.name}</div>
                    <LimitsEditor idPrefix={`personal-key-${k.id}`} draft={editing?.draft ?? emptyDraft()}
                      onChange={(draft) => setEditing((current) => current && current.id === k.id ? { ...current, draft } : current)}
                      fields={[...limitFields()]} disabled={busy} />
                    <div className={styles.row}>
                      <button type="button" onClick={saveLimits} disabled={busy}>Save limits</button>
                      <button type="button" className="ghost" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
