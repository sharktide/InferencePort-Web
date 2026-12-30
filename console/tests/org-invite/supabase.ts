/* A signed-in user, without a Supabase project behind it. */
const session = {
  access_token: "test-access-token",
  user: { id: "test-user", email: "invitee@example.com", created_at: "2020-01-01T00:00:00Z", user_metadata: {}, app_metadata: {} },
};

export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
  };
}
