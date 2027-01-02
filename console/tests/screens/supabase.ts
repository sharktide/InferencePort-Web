/* A signed-in sample user, without a Supabase project behind it. */
const session = {
  access_token: "sample-token",
  user: { id: "u_ada", email: "ada@acme.test", created_at: "2026-01-01T00:00:00Z", user_metadata: {}, app_metadata: { provider: "email" }, identities: [] },
};

export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: session.user } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
      getUserIdentities: async () => ({ data: { identities: [] }, error: null }),
      mfa: { listFactors: async () => ({ data: { totp: [], all: [] }, error: null }) },
    },
  };
}
