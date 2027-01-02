"use client";

import { useEffect, useState } from "react";
import panel from "../Panel.module.css";
import s from "./security.module.css";
import { useModal } from "../../../Modal";
import type { OrgApi, OrgDetail, OrgScim } from "@/lib/orgs";
import { CopyField, ErrorNote, LockedNote, errMsg } from "./SecurityWidgets";

/** SCIM user provisioning: the identity provider adds and removes members with a token an owner creates here. */
export default function SecurityScim({ api, org }: { api: OrgApi; org: OrgDetail }) {
  const modal = useModal();
  // Undefined until the API that serves SCIM is deployed; render nothing rather than a wrong upgrade prompt.
  const allowed = org.entitlements.scim;
  const canManage = org.caps.includes("sso.manage");
  const isOwner = org.role === "owner";

  const [scim, setScim] = useState<OrgScim | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A downgraded organization still sees its token, so it can be removed.
  const load = canManage && allowed !== undefined;

  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    api.scim(org.slug)
      .then((r) => { if (!cancelled) { setScim(r.scim); setError(null); } })
      .catch((e: unknown) => { if (!cancelled) setError(errMsg(e)); });
    return () => { cancelled = true; };
    // `org` is reloaded after SSO or domain changes, which decide whether a token can be created.
  }, [api, org, load]);

  if (allowed === undefined || !canManage) return null;

  const create = async () => {
    setBusy(true); // before asking, so a second click cannot queue another replacement
    if (scim?.token) {
      const ok = await modal.confirm(
        "The current token stops working at once. Your identity provider needs the new one to keep syncing.",
        "Replace the SCIM token?",
      );
      if (!ok) { setBusy(false); return; }
    }
    setError(null);
    try {
      const r = await api.createScimToken(org.slug);
      setScim(r.scim);
      setToken(r.token);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    const ok = await modal.confirm(
      "Your identity provider can no longer add or remove members. Current members keep their access.",
      "Turn off SCIM?",
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api.removeScimToken(org.slug);
      setToken(null);
      setScim((current) => (current ? { ...current, token: null } : current));
      setScim((await api.scim(org.slug)).scim);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={panel.card} aria-labelledby="sec-scim">
      <h2 id="sec-scim" className={`${panel.heading} ${s.sectionTitle}`}>SCIM provisioning</h2>
      <p className={s.sectionIntro}>Add and remove members automatically from Okta, Microsoft Entra ID or another identity provider.</p>

      {!allowed && !scim?.token ? (
        <LockedNote>
          <strong>SCIM provisioning is available on the Team plan.</strong>
          <br />Upgrade in Billing to enable it for this organization.
        </LockedNote>
      ) : (
        <div className={s.sectionCard}>
          <ErrorNote message={error} />
          {!scim ? (
            !error && <div className={s.state} role="status"><span className={panel.spinner} aria-hidden="true" />Loading SCIM settings…</div>
          ) : (
            <>
              <div className={s.kvItem}>
                <span className={s.kvLabel}>Status</span>
                <span>
                  <span className={`${s.chip} ${scim.token ? s.chipOk : s.chipOff}`}>{scim.token ? "On" : "Off"}</span>
                  {scim.token && (
                    <span className={s.hint} style={{ marginLeft: "0.6rem" }}>
                      {scim.users.active} active of {scim.users.total} provisioned.{" "}
                      {scim.token.last_used_at ? `Last sync ${new Date(scim.token.last_used_at).toLocaleString()}.` : "Not synced yet."}
                    </span>
                  )}
                </span>
              </div>
              {!scim.sso_configured && !scim.token && (
                <div className={`${s.callout} ${s.calloutWarn}`}>Set up single sign-on above before turning on SCIM.</div>
              )}
              <CopyField label="SCIM base URL" value={`${api.apiBase.replace(/\/$/, "")}${scim.base_path}`} />
              {token && (
                <>
                  <div className={`${s.callout} ${s.calloutWarn}`} role="status">Copy this token now. It is not shown again.</div>
                  <CopyField label="SCIM token" value={token} />
                </>
              )}
              {!isOwner && <span className={s.hint}>Only an owner can create the token.</span>}
              <div className={s.actions}>
                {isOwner && allowed && (
                  <button disabled={busy || (!scim.sso_configured && !scim.token)} onClick={() => void create()}>
                    {scim.token ? "Replace token" : "Create token"}
                  </button>
                )}
                {scim.token && <button className="ghost danger" disabled={busy} onClick={() => void turnOff()}>Turn off SCIM</button>}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
