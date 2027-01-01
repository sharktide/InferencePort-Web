"use client";

/* Organization context. One place decides "who am I working as": a personal account or one of my organizations.
   While an org is active, every API request to the InferencePort API carries the X-InferencePort-Org header, so the
   playground, models, agents and usage all bill and apply policy as that org. Personal-only endpoints are exempt. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createOrgApi, ORG_HEADER, type OrgApi, type OrgSummary } from "../../lib/orgs";

const STORAGE_KEY = "console-org";
const WORKSPACE_PARAM = "workspace";
const SLUG_RE = /^[a-z0-9-]{1,40}$/i;

function readSharedWorkspace(): string | null {
  const params = new URLSearchParams(window.location.search);
  for (const key of ["org", WORKSPACE_PARAM]) {
    const slug = params.get(key);
    if (slug && SLUG_RE.test(slug)) return slug.toLowerCase();
  }
  return null;
}
/* The header only matters where usage is billed or the org wallet is shown. Read-only lookups (models, agents) stay
   header-free so an exhausted org budget or a role that cannot spend never breaks them. */
const ORG_BILLED = /^\/v1\/(chat|images|videos|audio|3d|embeddings|me|credits)(\/|\?|$)/;
/* Server-side refresh trigger, e.g. after a first SSO sign-in joined the user to an organization. */
export const ORGS_CHANGED_EVENT = "console:orgs-changed";

export interface OrgContextValue {
  /** null until loaded (or while signed out) */
  orgs: OrgSummary[] | null;
  activeSlug: string | null;
  activeOrg: OrgSummary | null;
  /** False until an explicitly requested organization is resolved and authorized. */
  workspaceReady: boolean;
  workspaceError: string | null;
  /** Set when the organization list could not be loaded; call refresh() to retry. */
  listError: string | null;
  /** Switch context. Pass null for the personal account. */
  setActiveSlug: (slug: string | null, explicitLink?: boolean) => void;
  refresh: () => Promise<void>;
  api: OrgApi;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function useOrgContext(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error("useOrgContext must be used inside <OrgProvider>");
  return ctx;
}

/** Safe variant for components that may render outside the provider (returns null). */
export function useOptionalOrgContext(): OrgContextValue | null {
  return useContext(OrgContext);
}

function readStored(userId: string | undefined): string | null {
  if (!userId) return null;
  try { return localStorage.getItem(`${STORAGE_KEY}:${userId}`) || null; } catch { return null; }
}
function writeStored(userId: string | undefined, slug: string | null) {
  if (!userId) return;
  const key = `${STORAGE_KEY}:${userId}`;
  try { slug ? localStorage.setItem(key, slug) : localStorage.removeItem(key); } catch { /* ignore */ }
}

export function OrgProvider({ session, apiBase, children }: { session: any; apiBase: string; children: ReactNode }) {
  const userId: string | undefined = session?.user?.id;
  const token: string | undefined = session?.access_token;
  const tokenRef = useRef<string | undefined>(token);
  tokenRef.current = token;
  const api = useMemo(() => createOrgApi(apiBase, () => tokenRef.current), [apiBase]);

  const [orgs, setOrgs] = useState<OrgSummary[] | null>(null);
  const [orgsToken, setOrgsToken] = useState<string | undefined>();
  const [selection, setSelection] = useState(() => {
    // OAuth credit approvals always use the personal account without changing the saved workspace.
    if (typeof window !== "undefined" && window.location.pathname.endsWith("/authorized-apps/") && new URLSearchParams(window.location.search).has("client_id")) return { slug: null, explicit: false };
    const shared = typeof window === "undefined" ? null : readSharedWorkspace();
    return { slug: shared ?? readStored(userId), explicit: shared !== null };
  });
  const requested = selection.slug;

  /* Browser history can restore a different organization's shared section link. */
  useEffect(() => {
    const onPopState = () => {
      const shared = readSharedWorkspace();
      if (shared) setSelection({ slug: shared, explicit: true });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const [listError, setListError] = useState<string | null>(null);

  const discoveryId = useRef(0);
  const refresh = useCallback(async () => {
    const attempt = ++discoveryId.current;
    const started = tokenRef.current;
    if (!started) { setOrgs(null); setListError(null); return; }
    try {
      const { orgs: list } = await api.list();
      if (tokenRef.current !== started || attempt !== discoveryId.current) return; /* signed out or switched account while loading */
      setOrgs(list);
      setOrgsToken(started);
      setListError(null);
    } catch (e) {
      if (tokenRef.current !== started || attempt !== discoveryId.current) return;
      setListError(e instanceof DOMException && ["AbortError", "TimeoutError"].includes(e.name) ? "Loading organizations timed out. Retry or choose your personal workspace." : e instanceof Error ? e.message : "Could not load your organizations");
    }
  }, [api]);

  useEffect(() => {
    const onChanged = () => { void refresh(); };
    window.addEventListener(ORGS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(ORGS_CHANGED_EVENT, onChanged);
  }, [refresh]);

  const signedIn = !!token;
  useEffect(() => {
    if (!signedIn) { setOrgs(null); setListError(null); return; }
    void refresh();
  }, [signedIn, token, refresh]);

  /* The active org must be one the user belongs to; otherwise fall back to personal. */
  const activeOrg = useMemo(
    () => (requested && orgs && orgsToken === token ? orgs.find((o) => o.slug === requested) ?? null : null),
    [requested, orgs, orgsToken, token],
  );
  const activeSlug = activeOrg?.slug ?? null;
  const workspaceReady = !requested || activeOrg !== null;
  const workspaceError = requested && !activeOrg ? (listError || (orgsToken === token && orgs !== null ? "You no longer have access to the selected organization. Choose another workspace or use your personal workspace." : null)) : null;

  /* Only discard a remembered preference after authoritative discovery succeeds.
     Explicit links remain unresolved until the user chooses a different workspace. */
  useEffect(() => {
    if (!requested || selection.explicit || !orgs || orgsToken !== token || activeOrg) return;
    // Do not mutate shared storage during automatic recovery: another tab may
    // have chosen a newer preference. Only explicit user choices write storage.
    setSelection({ slug: null, explicit: false });
  }, [requested, selection.explicit, orgs, orgsToken, token, activeOrg]);

  const setActiveSlug = useCallback((slug: string | null, explicitLink = false) => {
    setSelection({ slug, explicit: slug !== null && explicitLink });
    if (!explicitLink) {
      writeStored(userId, slug);
      // A manual selection supersedes any pending deep link, including on reload.
      const params = new URLSearchParams(window.location.search);
      if (params.has("org") || params.has(WORKSPACE_PARAM)) {
        params.delete("org");
        params.delete(WORKSPACE_PARAM);
        if (slug) params.set(WORKSPACE_PARAM, slug);
        const query = params.toString();
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
      }
    }
  }, [userId]);

  /* Add the org header to API requests while an org is active. Restored on cleanup. */
  useEffect(() => {
    if (typeof window === "undefined" || !activeSlug) return;
    const original = window.fetch;
    const base = apiBase.replace(/\/$/, "");
    window.fetch = function patchedFetch(input: RequestInfo | URL, init?: RequestInit) {
      try {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith(base) && ORG_BILLED.test(url.slice(base.length))) {
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          if (!headers.has(ORG_HEADER)) headers.set(ORG_HEADER, activeSlug);
          return original.call(window, input, { ...init, headers });
        }
      } catch { /* fall through to the untouched request */ }
      return original.call(window, input, init);
    } as typeof window.fetch;
    return () => { window.fetch = original; };
  }, [activeSlug, apiBase]);

  const value = useMemo<OrgContextValue>(
    () => ({ orgs, activeSlug, activeOrg, workspaceReady, workspaceError, listError, setActiveSlug, refresh, api }),
    [orgs, activeSlug, activeOrg, workspaceReady, workspaceError, listError, setActiveSlug, refresh, api],
  );
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}
