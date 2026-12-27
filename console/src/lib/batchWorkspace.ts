/** Keep batch request authorization tied to the workspace that initiated it. */
export function batchRequestInit(
	apiBase: string,
	token: string,
	orgSlug: string | undefined,
	init: RequestInit,
	signal: AbortSignal,
) {
	const base = new URL(apiBase);
	if (
		base.protocol !== "https:" ||
		!(
			base.hostname === "api.inferenceport.ai" ||
			base.hostname === "staging-api.inferenceport.ai" ||
			base.hostname.endsWith(".api.inferenceport.ai")
		) ||
		base.username ||
		base.password ||
		base.search ||
		base.hash
	) {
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

export function batchRows(lines: string[], endpoint: string, settings: Record<string, unknown>) {
	if (!settings.model || !lines.length || lines.length > 50000)
		throw new Error("Select a model and enter 1–50,000 inputs.");
	const chat = endpoint === "/v1/chat/completions";
	const prefix = Array.isArray(settings.messages) ? settings.messages : [];
	return lines.map(
		(content, index) =>
			JSON.stringify({
				custom_id: "row-" + (index + 1),
				method: "POST",
				url: endpoint,
				body: chat
					? { ...settings, stream: undefined, messages: [...prefix, { role: "user", content }] }
					: { ...settings, input: content },
			}) + "\n",
	);
}

/** Tier variants and workspace aliases inherit the base object's fields in the playground.
 * Neither selector is evidence of a native batch route for that exact model. */
export function supportsBatch(model: any, endpoint: string): boolean {
  return !!model?.id && model.is_ready !== false && !model.resolved_model &&
    !model.base_model && (!model.service_tier || model.service_tier === "standard") &&
    Array.isArray(model.batch_endpoints) && model.batch_endpoints.includes(endpoint);
}
