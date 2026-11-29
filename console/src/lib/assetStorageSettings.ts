import type { AssetPolicy } from "../components/console/panels/AssetStorageEditor";

export type AssetMode = "inherit" | "disabled" | "custom";
export type AssetSnapshot = { mode: AssetMode; policy: AssetPolicy };
export type AssetBucket = { id: string; name: string; status: string; visibility?: "public" | "private" };
export type AssetCall = (path: string, init?: RequestInit) => Promise<any>;

function equal(a: unknown, b: unknown) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  }
  return a === b;
}

export function snapshotEqual(a: AssetSnapshot, b: AssetSnapshot) {
  return a.mode === b.mode && (Object.keys(a.policy) as (keyof AssetPolicy)[]).every(k => equal(a.policy[k], b.policy[k]));
}

/** Merge only fields edited locally; refuse to silently overwrite a conflicting edit. */
export function mergeAssetPolicy(base: AssetSnapshot, draft: AssetSnapshot, latest: AssetSnapshot): AssetSnapshot {
  const conflict = () => { throw new Error("Asset storage settings changed elsewhere. Reopen settings to review the latest policy."); };
  if (draft.mode !== base.mode) {
    if (!snapshotEqual(base, latest) && !snapshotEqual(draft, latest)) conflict();
    return draft;
  }
  if (latest.mode !== base.mode) {
    if (snapshotEqual(base, draft)) return latest;
    conflict();
  }
  if (draft.mode !== "custom") return latest;
  const merged = { ...latest.policy };
  function mergeField<K extends keyof AssetPolicy>(key: K) {
    if (equal(base.policy[key], draft.policy[key])) return;
    if (!equal(base.policy[key], latest.policy[key]) && !equal(draft.policy[key], latest.policy[key])) conflict();
    merged[key] = draft.policy[key];
  }
  // Mode + model selection and bucket + expiry are related settings. Treat
  // model filters as a unit to avoid mixing incompatible concurrent choices.
  const filter = (p: AssetPolicy) => JSON.stringify([p.model_mode, [...p.models].sort()]);
  if (filter(draft.policy) !== filter(base.policy) && filter(latest.policy) !== filter(base.policy)
      && filter(draft.policy) !== filter(latest.policy)) conflict();
  for (const key of Object.keys(base.policy) as (keyof AssetPolicy)[]) mergeField(key);
  return { mode: draft.mode, policy: merged };
}

export function normalizeAssetPolicy(policy: AssetPolicy, buckets: AssetBucket[]): AssetPolicy {
  const next = { ...policy };
  const validExpiry = Number.isInteger(next.expires_in) && next.expires_in >= 60 && next.expires_in <= 604800;
  // The server validates hidden fields too. Normalize invalid hidden values so
  // users can turn storage off or switch to public storage without a dead end.
  if (!next.enabled) {
    if (next.model_mode !== "all" && !next.models.length) next.model_mode = "all";
    if (!validExpiry) next.expires_in = 86400;
    return next;
  }
  const bucket = buckets.find(b => b.id === next.bucket_id && b.status === "active");
  if (!bucket) throw new Error("Select a writable bucket.");
  if (next.model_mode !== "all" && !next.models.length) throw new Error("Select at least one model.");
  if (!validExpiry) {
    if (bucket.visibility === "public") next.expires_in = 86400;
    else throw new Error("Enter a whole-number URL lifetime from 60 to 604800 seconds.");
  }
  return next;
}

export async function loadAssetBuckets(call: AssetCall, isCurrent: () => boolean): Promise<AssetBucket[]> {
  const seen = new Set<string>();
  const list = new Map<string, AssetBucket>();
  let token: string | null = null;
  for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
    if (!isCurrent()) throw new Error("Workspace changed.");
    const q = new URLSearchParams({ limit: "100" });
    if (token) q.set("continuation_token", token);
    const page = await call("/v1/buckets?" + q.toString());
    if (!isCurrent()) throw new Error("Workspace changed.");
    if (!Array.isArray(page?.buckets)) throw new Error("Invalid bucket list returned by server.");
    for (const bucket of page.buckets) list.set(bucket.id, bucket);
    token = page.continuation_token || null;
    if (!token) return [...list.values()];
    if (typeof token !== "string" || seen.has(token)) throw new Error("Bucket pagination repeated a cursor. Retry loading settings.");
    seen.add(token);
  }
  throw new Error("Too many bucket pages. Retry loading settings.");
}
