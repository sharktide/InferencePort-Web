"use client";
import { useCallback, useEffect, useState } from "react";
import type { OrgApi, OrgDetail } from "../../../lib/orgs";
import { navigateConsole } from "../ContextSwitcher";
import Icon, { type IconName } from "../../Icon";
import LoadingState from "../LoadingState";
import AssetConversionSettings from "./AssetConversionSettings";
import ModelAliasSettings from "./ModelAliasSettings";
import AssetStorageSettings, { useAssetCall, type AssetCall } from "./AssetStorageSettings";
import { type AssetPolicy } from "./AssetStorageEditor";
import styles from "./Panel.module.css";
import ui from "./AssetStorage.module.css";

const personalLinks: { title: string; description: string; tab: string; icon: IconName }[] = [
  { title: "Account", description: "Profile, sign-in and account security.", tab: "account", icon: "user-circle" },
  { title: "Connected apps", description: "Manage authorized integrations.", tab: "authorized-apps", icon: "plugs-connected" },
];
const orgLinks: typeof personalLinks = [
  { title: "Policies", description: "Model access, key restrictions and member limits.", tab: "org-policies", icon: "shield-check" },
  { title: "Security", description: "Organization security and access controls.", tab: "org-security", icon: "lock-simple" },
  { title: "Desktop app", description: "Workspace desktop preferences.", tab: "org-desktop", icon: "plugs-connected" },
  { title: "Notifications", description: "Organization notification preferences.", tab: "org-notifications", icon: "warning-circle" },
];

function WorkspaceSettings({ call, canManage, canManageAliases, organization }: { call: AssetCall; canManage: boolean; canManageAliases: boolean; organization: boolean }) {
  const [policy, setPolicy] = useState<AssetPolicy | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [aliasesOpen, setAliasesOpen] = useState(false);
  useEffect(() => {
    if (!canManage) return;
    let current = true;
    setPolicy(null); setError("");
    call("/v1/buckets/asset-storage").then(saved => {
      if (!saved?.policy || typeof saved.policy.enabled !== "boolean") throw new Error("Invalid policy returned by server.");
      if (current) setPolicy(saved.policy);
    }).catch(e => { if (current) setError(e instanceof Error ? e.message : "Unable to load asset storage."); });
    return () => { current = false; };
  }, [call, retry, canManage]);
  return <div className={ui.settingsPage}>
    <div className={ui.pageIntro}><p>Manage defaults and preferences for {organization ? "this organization" : "your personal workspace"}.</p></div>
    {(canManage || canManageAliases) && <section className={ui.settingsSection} aria-labelledby="generation-settings">
      <h3 id="generation-settings">Generation</h3>
      {canManage && <div className={ui.settingRow}>
        <div className={ui.settingIcon}><Icon name="cube" size={22}/></div>
        <div className={ui.settingCopy}><strong>Asset storage</strong><p>Automatically store generated images, video, audio and 3D assets in Buckets. Individual API keys can inherit or override this policy.</p>
          {policy && <span className={ui.policyState}><span data-enabled={policy.enabled}/>{policy.enabled ? "Enabled" : "Disabled"}</span>}
          {error && <p className={ui.error} role="alert">{error}</p>}
        </div>
        {policy ? <button type="button" className="ghost" onClick={() => setOpen(true)}>Configure</button> : error ? <button type="button" className="ghost" onClick={() => setRetry(x => x + 1)}>Retry</button> : <LoadingState label="Loading" compact/>}
      </div>}
      {canManageAliases && <div className={ui.settingRow}>
        <div className={ui.settingIcon}><Icon name="cube" size={22}/></div>
        <div className={ui.settingCopy}><strong>Model aliases</strong><p>Use stable model IDs and change their targets globally without updating your applications.</p></div>
        <button type="button" className="ghost" onClick={() => setAliasesOpen(true)}>Configure</button>
      </div>}
    </section>}
    {canManageAliases && <section className={ui.settingsSection} aria-labelledby="asset-conversion-settings">
      <h3 id="asset-conversion-settings">Asset conversion</h3>
      <AssetConversionSettings call={call}/>
    </section>}
    <section className={ui.settingsSection} aria-labelledby="related-settings">
      <h3 id="related-settings">{organization ? "Organization" : "Account"}</h3>
      {(organization ? orgLinks : personalLinks).map(item => <div className={ui.settingRow} key={item.tab}>
        <div className={ui.settingIcon}><Icon name={item.icon} size={22}/></div>
        <div className={ui.settingCopy}><strong>{item.title}</strong><p>{item.description}</p></div>
        <button type="button" className="ghost" onClick={() => navigateConsole(item.tab)}>Manage</button>
      </div>)}
    </section>
    {aliasesOpen && canManageAliases && <ModelAliasSettings call={call} onClose={() => setAliasesOpen(false)}/>}
    {open && canManage && <AssetStorageSettings call={call} onClose={() => setOpen(false)} onSaved={setPolicy}/>}
  </div>;
}

export default function SettingsPanel({ session, apiBase }: { session: any; apiBase: string }) {
  const call = useAssetCall(apiBase, session?.access_token);
  return <div className={`${styles.panel} ${styles.active}`}><section className={`${styles.card} ${styles.wide}`}>
    <h1 className={ui.pageTitle}>Settings</h1>
    <WorkspaceSettings key={session?.user?.id ?? "personal"} call={call} canManage={!!session?.access_token} canManageAliases={!!session?.access_token} organization={false}/>
  </section></div>;
}

export function OrganizationSettings({ api, org, userId }: { api: OrgApi; org: OrgDetail; userId?: string }) {
  const call = useCallback((path: string, init?: RequestInit) => api.assetStorageCall(org.slug, path, init), [api, org.slug]);
  return <WorkspaceSettings key={org.id + ":" + userId} call={call} canManage={org.caps.includes("storage.admin")} canManageAliases={org.caps.includes("policies.manage")} organization/>;
}
