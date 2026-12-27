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
