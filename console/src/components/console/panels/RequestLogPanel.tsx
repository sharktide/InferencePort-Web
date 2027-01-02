"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useOrgContext } from "../OrgContext";
import Icon from "../../Icon";
import panel from "./Panel.module.css";
import shared from "./orgs/orgs.module.css";

interface RequestRow {
  id: number;
  request_id: string;
  created_at: string;
  route: string;
  model: string | null;
  status: number;
  duration_ms: number;
  credits: number;
  key_prefix: string | null;
  user_email: string | null;
}

interface RequestPage { requests: RequestRow[]; next_before_id: number | null; retention_days: number }

const when = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};
const took = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/* Metadata about recent API requests, for the personal account or the active workspace. */
export default function RequestLogPanel({ session, apiBase }: { session: Session | null; apiBase: string }) {
  const { activeSlug } = useOrgContext();
  const token = session?.access_token;
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A slower, older query must not overwrite a newer one.
  const latest = useRef(0);

  const load = useCallback(async (beforeId: number | null) => {
    if (!token) return;
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    const path = activeSlug ? `/v1/orgs/${encodeURIComponent(activeSlug)}/requests` : "/v1/requests";
    const query = new URLSearchParams({ limit: "50" });
    if (errorsOnly) query.set("errors", "true");
    if (beforeId !== null) query.set("before_id", String(beforeId));
    try {
      const res = await fetch(`${apiBase}${path}?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        // Older APIs have no such route.
        if (res.status === 404 && (!activeSlug || body?.detail === "Not Found")) throw new Error("The request log is not available yet.");
        throw new Error(typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`);
      }
      if (id !== latest.current) return;
      if (!body) throw new Error("The request log could not be loaded. Try Refresh.");
      const page = body as RequestPage;
      setRows((prev) => (beforeId === null ? page.requests : [...prev, ...page.requests]));
      setNext(page.next_before_id);
      setDays(page.retention_days);
    } catch (e) {
      if (id !== latest.current) return;
      const timedOut = e instanceof Error && e.name === "TimeoutError";
      setError(timedOut ? "The request log took too long to load. Try Refresh." : e instanceof Error ? e.message : String(e));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [apiBase, token, activeSlug, errorsOnly]);

  useEffect(() => {
    setRows([]);
    setNext(null);
    void load(null);
  }, [load]);

  if (!token) return <section className={panel.card}><p className={panel.muted}>Sign in to see your requests.</p></section>;

  return (
    <section className={panel.card} aria-labelledby="request-log">
      <div className={shared.sectionHead} style={{ marginTop: 0 }}>
        <h2 id="request-log" className={panel.heading} style={{ marginBottom: 0 }}>Recent requests</h2>
        <label className={shared.checkItem}>
          <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} />
          Errors only
        </label>
        <button type="button" className="ghost" disabled={loading} onClick={() => void load(null)}>Refresh</button>
      </div>
      <p className={panel.muted}>
        Kept for {days} days. Prompts and outputs are never stored here. New requests appear after a short delay.
      </p>

      {error && <div className={`${shared.callout} ${shared.calloutError}`} role="alert">{error}</div>}

      {rows.length === 0 ? (
        !error && <p className={panel.muted} role="status">{loading ? "Loading requests…" : "No requests to show."}</p>
      ) : (
        <div className={shared.tableWrap}>
          <table className={`${shared.table} ${shared.tableWide}`} aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Status</th>
                <th scope="col">Model</th>
                <th scope="col">Endpoint</th>
                <th scope="col">Duration</th>
                <th scope="col">Credits</th>
                {activeSlug && <th scope="col">Member</th>}
                <th scope="col">Key</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} title={r.request_id}>
                  <td data-label="Time">{when(r.created_at)}</td>
                  <td data-label="Status">
                    <span className={`${shared.badge} ${r.status >= 400 ? shared.badgeCrit : shared.badgeOk}`}>
                      {r.status >= 400 && <Icon name="warning" size={12} aria-hidden="true" />}
                      {r.status}
                    </span>
                  </td>
                  <td data-label="Model" className={shared.wrapAnywhere}>{r.model ?? "—"}</td>
                  <td data-label="Endpoint" className={shared.mono}>{r.route}</td>
                  <td data-label="Duration">{took(r.duration_ms)}</td>
                  <td data-label="Credits">{r.credits ? r.credits.toLocaleString(undefined, { maximumFractionDigits: 6 }) : "0"}</td>
                  {activeSlug && <td data-label="Member" className={shared.wrapAnywhere}>{r.user_email ?? "—"}</td>}
                  <td data-label="Key" className={shared.mono}>{r.key_prefix ? `${r.key_prefix}…` : "Console"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {next !== null && (
        <div className={shared.formRow} style={{ marginTop: "1rem" }}>
          <button type="button" className="ghost" disabled={loading} onClick={() => void load(next)}>
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </section>
  );
}
