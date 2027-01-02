// Account deletion goes through a same-origin proxy (see vercel.json). The
// password check answers with a `pw_verified` cookie that delete_account reads
// back; set by supabase.co directly it is a third-party cookie, which Safari
// (and every iPhone browser) blocks.

const FUNCTIONS_ORIGIN = "https://dpixehhdbtzsbckfektd.supabase.co/functions/v1/";
const PROXIED_FUNCTIONS = ["verify_password", "delete_account"];
const PROXY_PATH = "/account-fn/";

export function accountFunctionUrl(endpoint: string, hostname: string): string {
  const proxied =
    hostname === "inferenceport.ai" ||
    hostname.endsWith(".inferenceport.ai") ||
    hostname.endsWith(".vercel.app");
  if (!proxied || !endpoint.startsWith(FUNCTIONS_ORIGIN)) return endpoint;
  const name = endpoint.slice(FUNCTIONS_ORIGIN.length);
  return PROXIED_FUNCTIONS.includes(name) ? PROXY_PATH + name : endpoint;
}

interface DeleteAccountRequest {
  verifyEndpoint: string;
  deleteEndpoint: string;
  hostname: string;
  accessToken: string;
  /** Only for accounts that sign in with a password. */
  credentials?: { email: string; password: string };
  fetchImpl?: typeof fetch;
}

export async function deleteAccount({
  verifyEndpoint,
  deleteEndpoint,
  hostname,
  accessToken,
  credentials,
  fetchImpl = fetch,
}: DeleteAccountRequest): Promise<void> {
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` };

  if (credentials) {
    const verified = await fetchImpl(accountFunctionUrl(verifyEndpoint, hostname), {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify(credentials),
    });
    if (verified.status === 429) throw new Error("Too many attempts. Wait a minute and try again.");
    if (!verified.ok) {
      const body = await verified.json().catch(() => ({}));
      throw new Error(body.error === "Invalid credentials" ? "Incorrect password." : "Password verification failed.");
    }
  }

  const deleted = await fetchImpl(accountFunctionUrl(deleteEndpoint, hostname), {
    method: "POST",
    credentials: "include",
    headers,
  });
  if (!deleted.ok) {
    const body = await deleted.json().catch(() => ({}));
    throw new Error(body.error || "Delete failed");
  }
}

/* The API can also remove organizations, storage and Sparkboxes. The functions
   above stay as the fallback while an API build does not offer it. */

interface DeletionOrg { name: string }

export interface DeletionPlan {
  password_required: boolean;
  organizations_to_transfer: DeletionOrg[];
  organizations_to_delete: (DeletionOrg & { credits: number })[];
  organizations_to_leave: DeletionOrg[];
  credits: number;
  storage: { buckets: number; objects: number };
  sparkboxes: number;
  api_keys: number;
}

interface ApiRequest {
  apiBase: string;
  accessToken: string;
  fetchImpl?: typeof fetch;
}

/** What deleting would remove, or null when this API does not offer it. */
export async function previewDeletion({ apiBase, accessToken, fetchImpl = fetch }: ApiRequest): Promise<DeletionPlan | null> {
  const res = await fetchImpl(`${apiBase}/v1/account/deletion`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 404 || res.status === 503) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || "Could not check your account. Try again.");
  return body as DeletionPlan;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : noun.endsWith("x") ? "es" : "s"}`;
const names = (orgs: DeletionOrg[]) => orgs.map((o) => o.name).join(", ");

/** Why the account cannot be deleted yet, or null. */
export function deletionBlocker(plan: DeletionPlan): string | null {
  if (!plan.organizations_to_transfer.length) return null;
  return `Transfer ownership before deleting your account: ${names(plan.organizations_to_transfer)}. Other people are still members.`;
}

/** The confirmation text: everything that goes with the account. */
export function deletionWarning(plan: DeletionPlan): string {
  const lines = ["This permanently deletes your account. It cannot be undone."];
  if (plan.organizations_to_delete.length) lines.push(`Organizations deleted: ${names(plan.organizations_to_delete)}`);
  if (plan.organizations_to_leave.length) {
    lines.push(`Organizations you leave: ${names(plan.organizations_to_leave)} (API keys you made there stop working)`);
  }
  if (plan.storage.buckets) {
    lines.push(`Storage deleted: ${count(plan.storage.buckets, "bucket")} with ${count(plan.storage.objects, "file")}`);
  }
  if (plan.sparkboxes) lines.push(`Sparkboxes deleted: ${plan.sparkboxes}`);
  if (plan.api_keys) lines.push(`API keys revoked: ${plan.api_keys}`);
  const credits = plan.credits + plan.organizations_to_delete.reduce((sum, org) => sum + org.credits, 0);
  if (credits > 0.0001) lines.push(`Unused credits you give up: ${credits.toFixed(2)}`);
  lines.push("Subscriptions are canceled immediately.");
  return lines.join("\n");
}

/** Call only after the user has accepted deletionWarning. */
export async function deleteAccountWithApi({
  apiBase, accessToken, password, fetchImpl = fetch,
}: ApiRequest & { password?: string }): Promise<void> {
  const res = await fetchImpl(`${apiBase}/v1/account/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ delete_data: true, forfeit_credits: true, ...(password ? { password } : {}) }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || "Delete failed");
  }
}
