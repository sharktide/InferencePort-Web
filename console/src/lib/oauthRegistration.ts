export type OAuthClientType = "public" | "confidential";
export type OAuthRegistration = { client_id: string; client_secret?: string };

export function registrationPayload(name: string, redirects: string, clientType: OAuthClientType) {
  const client_name = name.trim();
  if (!client_name || client_name.length > 100) throw new Error("Enter an application name (up to 100 characters).");
  const redirect_uris = [...new Set(redirects.split(/\r?\n/).map(uri => uri.trim()).filter(Boolean))];
  if (!redirect_uris.length || redirect_uris.length > 10) throw new Error("Enter 1–10 redirect URIs, one per line.");
  for (const uri of redirect_uris) {
    let url: URL;
    try { url = new URL(uri); } catch { throw new Error("Every redirect URI must be an absolute URL."); }
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (!url.hostname || url.username || url.password || uri.includes("#") || /[\s*\\]/.test(uri) ||
        !(url.protocol === "https:" || (url.protocol === "http:" && loopback))) {
      throw new Error("Use exact HTTPS redirect URIs, or HTTP on localhost for development. Wildcards, fragments and credentials are not allowed.");
    }
  }
  return { client_name, redirect_uris, client_type: clientType,
    token_endpoint_auth_method: clientType === "public" ? "none" : "client_secret_basic",
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
}

export async function registerOAuthClient(config: { url?: string; publishableKey?: string } | undefined,
  payload: ReturnType<typeof registrationPayload>, request: typeof fetch = fetch): Promise<OAuthRegistration> {
  if (!config?.url || !config.publishableKey) throw new Error("OAuth registration is not configured.");
  const url = new URL(config.url);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("OAuth registration requires a secure Auth endpoint.");
  }
  const response = await request(config.url.replace(/\/+$/, "") + "/auth/v1/oauth/clients/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.publishableKey },
    body: JSON.stringify(payload),
    credentials: "omit", cache: "no-store", redirect: "error",
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error("Dynamic OAuth registration is unavailable.");
    if (response.status === 429) throw new Error("Too many registration requests. Please try again later.");
    if (response.status === 400 || response.status === 422) throw new Error("The OAuth server rejected the application details. Check your name and redirect URIs.");
    throw new Error("The OAuth server could not register the application. Check with support before retrying.");
  }
  const data = await response.json();
  if (typeof data?.client_id !== "string" || !data.client_id ||
      (payload.client_type === "confidential" && (typeof data.client_secret !== "string" || !data.client_secret))) {
    throw new Error("The registration response was incomplete. Check with support before registering again.");
  }
  return { client_id: data.client_id, ...(payload.client_type === "confidential" ? { client_secret: data.client_secret } : {}) };
}
