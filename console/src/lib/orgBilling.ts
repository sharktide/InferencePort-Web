/* The organization header only matters where usage is billed or the org wallet is shown. Read-only lookups (models,
   agents) stay header-free so an exhausted org budget or a role that cannot spend never breaks them. */
const ORG_BILLED = /^\/v1\/(chat|images|videos|audio|3d|embeddings|systemone|me|credits)(\/|\?|$)/;

/** Whether a request to this API path (without the host) is billed to the active organization. */
export function isOrgBilled(path: string): boolean {
  return ORG_BILLED.test(path);
}
