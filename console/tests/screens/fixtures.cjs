/* Made-up sample data. No real customer data. */
const iso = (d) => new Date(d).toISOString();
const entitlements = {
  name: "Team", price_label: "$20", tagline: "For growing teams", support: "Email", max_members: 100, max_teams: 20, max_api_keys: 100,
  audit_retention_days: 90, audit_export: true, audit_webhook: true, usage_export: true, usage_reports: true, domain_verification: true,
  invite_domain_restriction: true, sso_saml: true, enforce_sso: true, ip_allowlist: true, key_ip_allowlist: true, spend_limits: true,
  member_budgets: true, key_restrictions: true, model_policy: true, key_policies: true, member_suspension: true, auditor_role: true,
  email_notifications: true, budget_alerts: true, desktop_policy: true, desktop_server_presets: true, unlimited_verifications: true,
};
const org = {
  id: "org_1", slug: "acme", name: "Acme Robotics", plan: "team", effective_plan: "team", role: "owner", member_count: 4,
  billing_email: "billing@acme.test", owner_email: "ada@acme.test", subscription_status: "active", current_period_end: iso("2027-02-01"),
  seat_limit: 4, created_at: iso("2026-11-01T12:00:00Z"), settings: { allowed_invite_domains: ["acme.test"], ip_allowlist: ["203.0.113.0/24"], default_member_role: "member", audit_webhook: null },
  caps: ["members.invite", "members.remove", "members.role", "members.limits", "keys.revoke", "keys.restrict", "audit.export", "sso.manage",
    "domains.manage", "usage.read", "usage.export", "org.update", "teams.manage", "billing.manage", "policies.manage", "security.manage", "audit.read", "notifications.manage"],
  entitlements, counts: { members: 4, teams: 2, api_keys: 2 }, seat_cap: 100,
};
const member = (n, role, source, spend) => ({ user_id: "u_" + n, email: `${n}@acme.test`, username: null, role, source, created_at: iso("2026-11-03"), team_ids: [], monthly_credit_limit: role === "member" ? 200 : null, allowed_models: null, allowed_modalities: null, suspended_at: null, month_spend: spend });
const apiKey = (id, name, spend) => ({ id, name, description: null, key_prefix: "sk-sample" + id, created_at: iso("2026-12-01"), last_used_at: iso("2027-01-01T15:00:00Z"), lastUsedAt: iso("2027-01-01T15:00:00Z"), createdAt: iso("2026-12-01"), prefix: "sk-sample" + id, expires_at: null, revoked_at: null, created_by_email: "ada@acme.test", created_by: "u_ada", monthly_credit_limit: 100, allowed_models: null, allowed_modalities: null, scopes: ["generation"], ip_allowlist: null, rate_limit_rpm: null, month_spend: spend });
const plan = (key, name, price, features) => ({ ...entitlements, key, name, seat_price_usd: price, price_label: price ? `$${price}` : "Custom", features, tagline: name === "Starter" ? "For small teams" : name === "Team" ? "For growing teams" : "For larger organizations", sales_terms: [] });
const invoice = (i, status, total, date) => ({ id: "in_" + i, number: "ACME-00" + i, status, kind: "subscription", description: "Team seats x 4", seats: 4, currency: "USD", subtotal: total, discount: 0, tax: 0, total, amount_paid: status === "paid" ? total : 0, amount_due: status === "paid" ? 0 : total, created: iso(date), due_date: null, period_start: iso(date), period_end: iso(date), paid_at: status === "paid" ? iso(date) : null, billing_reason: "subscription_cycle", receipt_number: null, hosted_invoice_url: "https://example.test/i", invoice_pdf: "https://example.test/i.pdf" });
const ledger = [
  { id: "l1", delta_credits: -2.4, balance_after: 25, entry_type: "usage", usage_kind: "text", units: 12000, unit_label: "tokens", model: "example-model", actor_email: "ada@acme.test", key_prefix: "sk-sample", source: null, created_at: iso("2027-01-01T15:00:00Z") },
  { id: "l2", delta_credits: 20, balance_after: 27.4, entry_type: "purchase", usage_kind: null, units: null, unit_label: null, model: null, actor_email: "ada@acme.test", key_prefix: null, source: "stripe", created_at: iso("2026-12-28T15:00:00Z") },
];
const usage = { by: "user", service: "all", days: 30, total_credits: 141.8, total_requests: 5120, total_charge_events: 5120, buckets: [
  { key: "a", label: "ada@acme.test", credits: 81.2, requests: 2900 }, { key: "b", label: "grace@acme.test", credits: 40.1, requests: 1500 }, { key: "c", label: "alan@acme.test", credits: 20.5, requests: 720 }] };

const ORG = "/v1/orgs/acme";
const routes = {
  "/v1/config": { supabase: { url: "https://supabase.invalid", publishableKey: "sample" }, dashboard: {}, billing: { packs: [{ id: "p10", credits: 10, price: 10, label: "10 credits" }, { id: "p50", credits: 50, price: 50, label: "50 credits" }, { id: "p200", credits: 200, price: 200, label: "200 credits" }] } },
  "/v1/me": { wallet: { balance_credits: 25, paid_credits: 20, promotional_credits: 5, lifetime_credits_purchased: 50 }, usage_summary: { totalCreditsUsed: 5.2, text: { units: 12000, credits: 2.4 } } },
  "/usage": { usage: { cloudChatDaily: { used: 12, limit: 50 }, imagesDaily: { used: 9, limit: 10 }, videosDaily: { used: 0, limit: 2 }, audioWeekly: { used: 1, limit: null }, aiShieldDaily: { used: 4, limit: 100 } } },
  "/v1/credits/ledger": { entries: ledger },
  "/v1/lightning-api-keys": { items: [apiKey("1", "Production server", 41.2), apiKey("2", "CI tests", 3.1)] },
  "/v1/lightning-api-keys/capabilities": { personalKeyRestrictions: true, keyScopes: true },
  "/v1/rewards": { rewards: [] },
  "/v1/deploy": { data: [
    { id: "d1", featherless_model_id: "meta-llama/Llama-3.1-8B-Instruct", display_model_id: "featherless/llama-3.1-8b", model_name: "Llama 3.1 8B Instruct", context_length: 131072, pricing_prompt_per_million: 0.15, pricing_completion_per_million: 0.2, monthly_fee: 0.5, status: "active", model_state: "warm", billing_cycle_start: iso("2026-12-20"), billing_cycle_end: iso("2027-01-20") },
    { id: "d2", featherless_model_id: "mistralai/Mistral-7B-Instruct-v0.3", display_model_id: "featherless/mistral-7b", model_name: "Mistral 7B", context_length: 32768, pricing_prompt_per_million: 0.1, pricing_completion_per_million: 0.15, monthly_fee: 0.5, status: "cancelled", created_at: iso("2026-11-02"), cancelled_at: iso("2026-12-02") }] },
  "/v1/deploy/models": { data: [{ featherless_model_id: "Qwen/Qwen2.5-7B-Instruct", model_name: "Qwen 2.5 7B", context_length: 32768, pricing_prompt_per_million: 0.1, pricing_completion_per_million: 0.15, monthly_fee: 0.5 }], pagination: { page: 1, total_pages: 3, total: 42 } },
  "/v1/sparkboxes/capabilities": { provisioning_enabled: true, management_enabled: true, runtime_enabled: true, can_manage: true, included_deployments: 3, additional_deployment_monthly_usd: 1, free_builds_per_day: 3, additional_build_usd: 0.1, sizes: [{ vcpus: 2, ram_gib: 4, usd_per_hour: "0.09", usd_per_second: "0.000025" }, { vcpus: 4, ram_gib: 8, usd_per_hour: "0.18", usd_per_second: "0.00005" }], runtimes: [{ id: "sentence-transformers", guest_implemented: true, pipelines: ["feature-extraction"] }] },
  "/v1/sparkboxes": { data: [
    { id: "s1", model_id: "BAAI/bge-small-en-v1.5", runtime: "sentence-transformers", pipeline: "feature-extraction", vcpus: 2, ram_gib: 4, keep_alive_seconds: 60, state: "hibernated", ready: true, compute_credits: 0.4, active_seconds: 1200, first_ready_at: iso("2026-12-22") },
    { id: "s2", model_id: "distilbert/distilbert-base-uncased-finetuned-sst-2-english", runtime: "transformers", pipeline: "text-classification", vcpus: 4, ram_gib: 8, keep_alive_seconds: 300, state: "building", ready: false, compute_credits: 0, active_seconds: 0 }], next_cursor: null },
  "/v1/models": { data: [{ id: "lightning/gpt-oss-120b", name: "GPT-OSS 120B" }] },
  "/v1/agents/profile": { username: "ada", has_username: true },
  "/v1/agents/models": { data: [
    { id: "agent/ada/support-bot", name: "Support Bot", description: "Answers common product questions.", backing_model: "lightning/gpt-oss-120b", visibility: "private", payer: "owner", is_owner: true, permissions: ["edit", "delete", "invite", "manage_members"] },
    { id: "agent/ada/release-notes", name: "Release notes writer", description: "Drafts release notes from a list of changes.", backing_model: "lightning/gpt-oss-120b", visibility: "public", registry: "published", payer: "caller", caller_pays: true, is_owner: true, permissions: ["edit", "delete"] }] },
  "/v1/agents/invites": { invites: [] },
  "/v1/agents/settings": { settings: { include_in_models: true } },
  "/v1/agents/registry": { data: [] },
  "/v1/buckets/status": { status: "available", endpoint: "https://example.test/s3/", object_writes_enabled: true, pricing: { status: "verified", rate_version: "sample-1", meters: {
    storage: { name: "Storage", unit: "gb_month", bands: [["0", "0.02"], ["1024", "0.015"]], effective_at: iso("2026-12-01") },
    egress: { name: "Data transfer", unit: "gb", bands: [["0", "0.05"]], effective_at: iso("2026-12-01") } } } },
  "/v1/buckets/workspace": { owner_kind: "user", owner_id: "u_ada", endpoint: "https://example.test/u_ada/s3/" },
  "/v1/buckets": { buckets: [
    { id: "b1", name: "model-weights", bytes_used: 5368709120, bytes_reserved: 0, quota_bytes: 10737418240, status: "active", visibility: "private" },
    { id: "b2", name: "public-assets", bytes_used: 104857600, bytes_reserved: 0, quota_bytes: 1073741824, status: "read_only", visibility: "public" }], continuation_token: null },
  "/v1/buckets/metadata": { buckets: [] },
  "/v1/buckets/s3-credentials": { credentials: [
    { id: "c1", access_key_id: "SAMPLEKEY0001", expires_at: iso("2027-02-01"), revoked_at: null, scopes: { permissions: ["storage.read"], key_prefixes: ["models/"], bucket_ids: ["b1"] } }], continuation_token: null },
  "/v1/credits/trial": { eligible: false },
  "/v1/credits/auto-topup": { packs: [{ pack: "p10", credits: 10, cents: 1000 }], settings: null },
  "/v1/credits/subscription": { terms: { enabled: true, bonus_every_months: 3, bonus_percent: 10 }, subscription: null, loyalty: null },
  "/subscription": { plan_key: "free", signed_up: iso("2026-11-01"), subscription: [] },
  "/tier-config": { plans: ["Free", "Light", "Core", "Creator"].map((name, i) => ({ key: i ? name.toLowerCase() : "free", name, order: i, price: i ? String(i * 8) + ".00" : "0.00", url: i ? "https://example.test/buy" : null, limits: { cloudChatDaily: 25 * (i + 1), imagesDaily: 5 * (i + 1), videosDaily: i, audioWeekly: 2 * i, aiShieldDaily: 100 * (i + 1) } })) },
  "/v1/orgs": { orgs: [{ id: "org_1", slug: "acme", name: "Acme Robotics", plan: "team", effective_plan: "team", role: "owner", member_count: 4 }] },
  "/v1/orgs/plans": { plans: [plan("starter", "Starter", 8, ["Shared credits", "Spend limits", "Usage exports"]), plan("team", "Team", 20, ["Shared credits", "SAML single sign-on", "Audit log and export", "Per-member budgets"]), plan("enterprise", "Enterprise", null, ["Everything in Team", "Longer audit retention", "Priority support"])] },
  [ORG]: { org },
  [ORG + "/members"]: { members: [member("ada", "owner", "creator", 41.2), member("grace", "admin", "invite", 12.5), member("alan", "member", "sso_jit", 88.1), member("edsger", "auditor", "invite", 0)] },
  [ORG + "/invitations"]: { invitations: [{ id: "i1", email: "barbara@acme.test", role: "member", team_ids: [], expires_at: iso("2027-01-09"), created_at: iso("2027-01-02"), invited_by_email: "ada@acme.test" }] },
  [ORG + "/teams"]: { teams: [{ id: "t1", slug: "platform", name: "Platform", description: "Infrastructure", member_count: 2, created_at: iso("2026-11-04") }] },
  [ORG + "/api-keys"]: { items: [apiKey("1", "Production server", 41.2), apiKey("2", "CI tests", 3.1)] },
  [ORG + "/usage/breakdown"]: usage,
  [ORG + "/billing"]: { billing: { plan: "team", effective_plan: "team", subscription_status: "active", current_period_end: iso("2027-02-01T12:00:00Z"), cancel_at_period_end: false, billing_email: "billing@acme.test", owner_email: "ada@acme.test", seats: 4, seat_price_usd: 20, monthly_estimate_usd: 80, next_invoice_usd: 80, discount: null, has_payment_method: true, has_billing_account: true, wallet: { balance_credits: 420, paid_credits: 400, promotional_credits: 20, lifetime_credits_purchased: 900 }, monthly_spend_limit: 500, month_spend: 141.8, packs: [{ id: "p10", credits: 10, price: 10 }, { id: "p50", credits: 50, price: 50 }], can_manage: true, sales_contact: "sales@example.test" } },
  [ORG + "/billing/ledger"]: { entries: ledger },
  [ORG + "/billing/invoices"]: { invoices: [invoice(3, "open", 80, "2027-01-01T12:00:00Z"), invoice(2, "paid", 80, "2026-12-01T12:00:00Z")], has_more: false, next_cursor: null },
  [ORG + "/billing/invoices/upcoming"]: { upcoming: { total: 80, discount: 0, currency: "USD", next_billing_date: iso("2027-02-01T12:00:00Z"), seats: 4, lines: [{ description: "Team seats", amount: 80, quantity: 4 }] } },
  [ORG + "/billing/details"]: { details: { has_billing_account: true, company_name: "Acme Robotics, Inc.", billing_email: "billing@acme.test", address: { line1: "1 Example Way", line2: null, city: "Springfield", state: "FL", postal_code: "00000", country: "US" }, tax_ids: [], po_number: "PO-1001", invoice_footer: null, payment_method: null } },
  [ORG + "/notifications"]: { notifications: { member_changes: true, security_alerts: true, billing_alerts: true, budget_alerts: true, receipts: false, budget_alert_percents: [80, 100], low_balance_threshold: 50, extra_recipients: ["finance@acme.test"], email_configured: true } },
  [ORG + "/policies"]: { policies: { allowed_models: null, allowed_modalities: null, require_key_expiry: true, max_key_lifetime_days: 90, default_member_monthly_limit: 200 } },
  [ORG + "/domains"]: { domains: [{ id: "d1", domain: "acme.test", verified_at: iso("2026-11-05"), txt_name: "_inferenceport.acme.test", txt_value: "verify=sample" }, { id: "d2", domain: "acme-labs.test", verified_at: null, txt_name: "_inferenceport.acme-labs.test", txt_value: "verify=sample-2" }] },
  [ORG + "/sso"]: { sso: { configured: false, enabled_for_plan: true, enforced: false, jit_provisioning: true, jit_default_role: "member", idp_metadata_url: null, idp_entity_id: null, supabase_provider_id: null, sp: { acs_url: "https://example.test/sso/acs", entity_id: "https://example.test/sso/metadata", metadata_url: "https://example.test/sso/metadata", sign_in_hint: "Sign in with your work email" } } },
  [ORG + "/audit"]: { events: [
    { id: 2, actor_id: "u_ada", actor_email: "ada@acme.test", actor_type: "user", action: "member.invited", target_type: "invitation", target_id: "i1", metadata: {}, ip: "203.0.113.4", user_agent: null, created_at: iso("2027-01-02T14:10:00Z") },
    { id: 1, actor_id: "u_grace", actor_email: "grace@acme.test", actor_type: "user", action: "api_key.created", target_type: "api_key", target_id: "k2", metadata: {}, ip: "203.0.113.9", user_agent: null, created_at: iso("2027-01-01T09:30:00Z") }], next_before_id: null, retention_days: 90 },
};
module.exports = { routes };
