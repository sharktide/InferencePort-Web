/** Keep batch request authorization tied to the workspace that initiated it. */
export function batchRequestInit(apiBase: string, token: string, orgSlug: string | undefined, init: RequestInit, signal: AbortSignal) {
  const base = new URL(apiBase);
  if (base.protocol !== "https:" || !(
    base.hostname === "api.inferenceport.ai" ||
    base.hostname === "staging-api.inferenceport.ai" ||
    base.hostname.endsWith(".api.inferenceport.ai")
  ) || base.username || base.password || base.search || base.hash) {
    throw new Error("Connect to a trusted Lightning API endpoint to use batches.");
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  // Empty explicitly means personal: the global console fetch wrapper must
  // not add a newly selected org to an older personal-workspace request.
  headers.set("X-InferencePort-Org", orgSlug ?? "");
  return { ...init, signal, cache: "no-store" as const, redirect: "error" as const, headers };
}

export function batchWorkspaceKey(apiBase: string, userId: string, orgId?: string) {
  return JSON.stringify([apiBase, userId, orgId]);
}

export function canSpendBatchCredits(role?: string) {
  return role === undefined || ["owner", "admin", "member"].includes(role);
}
