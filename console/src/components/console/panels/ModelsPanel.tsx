"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./Panel.module.css";
import tierStyles from "./ServiceTiers.module.css";
import Icon from "../../Icon";
import ModelProviders, { ModelDataPolicy } from "./ModelProviders";
import { navigateConsole } from "../ContextSwitcher";
import { useOptionalOrgContext } from "../OrgContext";
import { formatModelPrice, formatPricing, modelType, modelStartingPrice, matchesModelPriceRange, compareModelPrice, formatDiscountedPrice } from "../../../lib/modelPricing";
import { STANDARD_TIER, hasPublishedTierPricing, modelForServiceTier, modelSelector, serviceTierOptions, tierLabel } from "../../../lib/serviceTiers";

interface Props { config: any; session: any; apiBase: string; theme?: "light" | "dark"; }
type Source = "p2g" | "gen";
type Mode = "text" | "image" | "video" | "audio" | "3d" | "embedding" | "realtime" | "decision";

const MODALITY_TABS: { value: "all" | Mode; label: string }[] = [
  { value: "all", label: "All" },
  { value: "text", label: "Text" },
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio" },
  { value: "3d", label: "3D" },
  { value: "embedding", label: "Embeddings" },
  { value: "realtime", label: "Realtime" },
  { value: "decision", label: "Decisions" },
];

function modelId(model: any) { return model?.id || model?.upstream_id || model?.openrouter?.slug || ""; }
function displayName(model: any) {
  const name = model?.name || modelId(model) || "Unnamed model";
  return (model?.type === "agent" || model?.managed_by === "inferenceport-agents") && model?.owned_by ? "@" + model.owned_by + "/" + name : name;
}
function ModelArtwork({ model }: { model: any }) {
  const [status, setStatus] = useState("loading");
  const normalized = String(modelId(model) || model?.name || "").toLowerCase().replace(/\//g, "_");
  const url = `https://huggingface.co/buckets/inferenceport-ai/model-info/resolve/compressed/${encodeURIComponent(normalized)}.webp?download=true`;
  return <div className={styles.modelDetailImageWrap}>
    {status !== "error" && <img className={styles.modelDetailImage} src={url} alt={displayName(model)} onLoad={() => setStatus("loaded")} onError={() => setStatus("error")} />}
    {status !== "loaded" && <div className={styles.modelDetailImagePlaceholder}>{displayName(model)}</div>}
  </div>;
}
function PublisherLogo({ model, theme }: { model: any; theme: "light" | "dark" }) {
  const [failed, setFailed] = useState(false);
  const explicit = typeof model?.logo === "string" ? model.logo.trim() : "";
  const publisher = model?.publisher_url;
  const url = explicit || (publisher === "inferenceport.ai"
    ? "https://dpixehhdbtzsbckfektd.supabase.co/storage/v1/object/public/general/inferenceport-ai-logo.png"
    : publisher ? `https://cdn.brandfetch.io/${encodeURIComponent(publisher)}?c=1idhv9JFxNDhJr50XTx${theme === "dark" ? "&theme=dark" : ""}` : "");
  useEffect(() => setFailed(false), [url]);
  return url && !failed ? <img className={styles.modelPublisherLogo} src={url} alt="" loading="lazy" onError={() => setFailed(true)} /> : null;
}
function pillClass(model: any) {
  switch (String(modelType(model)).toLowerCase()) {
    case "text": return styles.isText;
    case "image": return styles.isConfigImage;
    case "3d": return styles.isConfig3d;
    case "audio": return styles.isConfigAudio;
    case "embedding": return styles.isConfigEmbedding;
    case "decision": return styles.isConfigDecision;
    case "realtime": return styles.isConfigRealtime;
    case "video": return styles.isConfigVideo;
    default: return styles.isConfig;
  }
}
function isTextModel(model: any) {
  return Array.isArray(model?.input_modalities) && model.input_modalities.includes("text") && Array.isArray(model?.output_modalities) && model.output_modalities.includes("text");
}
function getMode(model: any, source: Source): Mode {
  const type = String(modelType(model)).toLowerCase();
  if (["text", "image", "video", "audio", "3d", "embedding", "realtime", "decision"].includes(type)) {
    if (source === "gen" && !["text", "image", "audio"].includes(type)) return "text";
    return type as Mode;
  }
  return "text";
}
function launchPlayground(source: Source, mode: Mode, id: string) {
  const launch = { source, mode, ...(id ? { modelId: id } : {}) };
  try { sessionStorage.setItem("console-playground-launch", JSON.stringify(launch)); } catch { /* storage can be unavailable */ }
  window.dispatchEvent(new CustomEvent("console-playground-launch", { detail: launch }));
  navigateConsole("playground");
}

export default function ModelsPanel({ session, apiBase, theme = "light" }: Props) {
  const [source, setSource] = useState<Source>("p2g");
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [modality, setModality] = useState<"featured" | "all" | Mode>("all");
  const [selected, setSelected] = useState<any | null>(null);
  const [tier, setTier] = useState(STANDARD_TIER);
  const [priceRange, setPriceRange] = useState("all");
  const [priceSort, setPriceSort] = useState<"default" | "asc" | "desc">("default");
  const [rewards, setRewards] = useState<{ owner: string; discounts: Record<string, number> }>({ owner: "", discounts: {} });
  const [catalogOwner, setCatalogOwner] = useState("");
  const ctx = useOptionalOrgContext();
  const owner = [apiBase, session?.access_token ?? "", ctx?.activeOrg?.id ?? "personal", source].join(":");
  const request = useRef<AbortController | null>(null);
  const detailRef = useRef<HTMLElement>(null);


  const loadModels = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = {};
      if (session?.access_token) headers.Authorization = "Bearer " + session.access_token;
      const endpoint = source === "p2g" ? "/v1/models" : "/gen/models";
      const response = await fetch(apiBase + endpoint, { headers, signal: controller.signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.detail || body?.error || "Unable to load models (" + response.status + ")");
      const data = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
      if (controller.signal.aborted) return;
      setCatalogOwner(owner);
      setModels(data.filter((model: any) => model?.is_ready !== false));
    } catch (e: any) {
      if (controller.signal.aborted) return;
      setModels([]);
      setError(e?.message || "Unable to load models.");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, [apiBase, session?.access_token, source, owner]);

  useEffect(() => { void loadModels(); return () => request.current?.abort(); }, [loadModels]);
  useEffect(() => { setSelected(null); }, [owner]);
  useEffect(() => {
    if (!session?.access_token) return;
    const controller = new AbortController();
    void fetch(apiBase + "/v1/rewards", { headers: { Authorization: "Bearer " + session.access_token }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) setRewards({ owner, discounts: data.opted_out ? {} : data.active_discounts || {} });
      }).catch(() => {});
    return () => controller.abort();
  }, [apiBase, session?.access_token, owner]);
  useEffect(() => {
    setTier(STANDARD_TIER);
    if (!selected) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    detailRef.current?.querySelector<HTMLElement>("button")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
      if (event.key !== "Tab") return;
      const controls = Array.from(detailRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? []);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("keydown", close); document.body.style.overflow = previousOverflow; previous?.focus(); };
  }, [selected]);

  const visibleModels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (catalogOwner !== owner) return [];
    const filtered = models.filter((model) => (modality === "featured" ? model?.featured === true : modality === "all" || getMode(model, source) === modality) && (!needle || [model?.name, model?.id, model?.upstream_id, model?.description, model?.publisher_url, modelType(model), model?.owned_by, Array.isArray(model?.service_tiers) ? model.service_tiers.join(" ") : ""]
        .filter(Boolean).join(" ").toLowerCase().includes(needle)) &&
      (source !== "p2g" || matchesModelPriceRange(modelStartingPrice(model), priceRange)));
    if (modality === "featured" && priceSort === "default") {
      const rank = (model: any) => Number.isFinite(model.featured_rank) ? model.featured_rank : Number.MAX_SAFE_INTEGER;
      return filtered.sort((a, b) => rank(a) - rank(b));
    }
    return source === "p2g" && (priceSort === "asc" || priceSort === "desc") ? [...filtered].sort((a, b) => compareModelPrice(a, b, priceSort)) : filtered;
  }, [models, query, modality, priceRange, priceSort, source, catalogOwner, owner]);

  const price = (model: any) => {
    if (source === "gen") return "1x multiplier";
    const listPrice = formatModelPrice(model) || formatPricing(model) || "Pricing varies";
    const discounts = rewards.owner === owner ? rewards.discounts : {};
    const id = modelId(model);
    const fixed = discounts["__fixed_" + id + "__"];
    if (typeof fixed === "number" && Number.isFinite(fixed) && fixed >= 0) return <><span className={styles.modelPriceOriginal}>{listPrice}</span><span className={styles.modelPriceDiscount}>${fixed.toFixed(2)}/M tokens</span></>;
    const match = Object.entries(discounts).find(([pattern]) => !pattern.startsWith("__") && pattern.endsWith("-*") && id.startsWith(pattern.slice(0, -2)));
    const percent = discounts[id] ?? discounts.__all_models__ ?? match?.[1] ?? 0;
    const discounted = formatDiscountedPrice(model, { type: "percent", percent, fixedPrice: 0 });
    return percent > 0 && discounted ? <><span className={styles.modelPriceOriginal}>{listPrice}</span><span className={styles.modelPriceDiscount}>{discounted}</span></> : listPrice;
  };
  const detailMode = selected ? getMode(selected, source) : "text";
  const detailTierOptions = selected ? serviceTierOptions(selected) : [];
  const detailSelector = selected ? modelSelector(modelId(selected), tier) : "";
  const detailTierModel = selected ? modelForServiceTier(selected, tier) : null;
  const tierPricingUnavailable = source === "p2g" && tier !== STANDARD_TIER && !!selected && !hasPublishedTierPricing(selected, tier);

  return (
    <div className={`${styles.panel} ${styles.active}`}>
      <section className={`${styles.card} ${styles.wide}`}>
        <div className={styles.heading}>Models</div>
        <div className={styles.tabs} role="tablist" aria-label="Model API source">
          {(["p2g", "gen"] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={source === value} className={`playground-tab ${styles.playgroundTab} ${source === value ? styles.active : ""}`} onClick={() => { if (value !== source) { setSource(value); if (value === "gen" && (priceSort === "asc" || priceSort === "desc")) setPriceSort("default"); setModality("all"); setSelected(null); } }}>{value === "p2g" ? "P2G API" : "Gen API"}</button>)}
        </div>
        <input type="search" placeholder="Search models by name, slug or publisher..." aria-label="Search models" value={query} onChange={(event) => setQuery(event.target.value)} className={styles.modelSearch} />
        <div className={styles.modelFilterRow} role="group" aria-label="Filter models by modality">
          <div className={styles.tabs}>
          {MODALITY_TABS.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={modality === value} className={`playground-tab ${styles.playgroundTab} ${modality === value ? styles.active : ""}`} onClick={() => setModality(value)}>{label}</button>
          ))}
          </div>
          <button type="button" aria-pressed={modality === "featured"} className={`${styles.playgroundTab} ${styles.modelFeaturedTab} ${modality === "featured" ? styles.active : ""}`} onClick={() => setModality("featured")}>Featured</button>
        </div>
        <div className={styles.modelPriceControls}>
          <label>Starting price<select value={priceRange} onChange={(event) => setPriceRange(event.target.value)} disabled={source !== "p2g"}>
            <option value="all">All prices</option><option value="zero">$0 rate</option><option value="lt1">Under $1</option><option value="1to5">$1–$5</option><option value="5to20">$5–$20</option><option value="gte20">$20+</option>
          </select></label>
          <label>Sort by<select value={priceSort} onChange={(event) => setPriceSort(event.target.value as typeof priceSort)}>
            <option value="default">Default order</option><option value="asc" disabled={source !== "p2g"}>Price: low to high</option><option value="desc" disabled={source !== "p2g"}>Price: high to low</option>
          </select></label>
        </div>
        <p className={styles.modelPriceHint}>{source === "p2g" ? "Uses the lowest published list rate per model (before rewards). Billing units vary by modality; models without prices sort last and are excluded from price ranges." : "Gen API uses credit multipliers rather than comparable USD model rates. Price controls are available for P2G API."}</p>
        <p className={`${styles.muted} ${styles.modelCount}`} aria-live="polite">{loading ? "Loading models…" : error || visibleModels.length + " model" + (visibleModels.length === 1 ? "" : "s")}</p>
        {!session && <p className={`${styles.muted} ${styles.tiny}`}>Sign in to view your available models and use Playground.</p>}
        {error && <button type="button" className="ghost" onClick={() => void loadModels()}>Retry models</button>}
        {!loading && !error && visibleModels.length === 0 && <p className={styles.muted}>No matching models.</p>}
        {(modality === "featured" ? MODALITY_TABS.filter(tab => tab.value !== "all").map(tab => ({ label: tab.label, models: visibleModels.filter(model => getMode(model, "p2g") === tab.value) })).filter(group => group.models.length > 0) : [{ label: "", models: visibleModels }]).map(group => (
          <div key={group.label || "all"} className={styles.modelCatalogGroup}>
            {group.label && <h3 className={styles.modelCatalogGroupTitle}>{group.label}</h3>}
            <div className={styles.modelsGrid}>
          {group.models.map((model, index) => {
            const id = modelId(model);
            const mode = getMode(model, source);
            const tiers = serviceTierOptions(model);
            return <article className={styles.modelCard} key={(id || "model") + "-" + index} role="button" tabIndex={0} aria-label={`Open ${displayName(model)} details`} aria-haspopup="dialog" onClick={() => setSelected(model)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(model); } }}>
              <PublisherLogo model={model} theme={theme} />
              <div className={styles.modelCardTop}>
                <span className={styles.modelCardName}>{displayName(model)}</span>
                <div style={{ display: "flex", gap: ".4rem", alignItems: "center", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {isTextModel(model) && model.model_state && <span className={styles.modelPill} style={{ color: model.model_state === "warm" ? "var(--success-ink)" : "var(--warn)" }}>{model.model_state === "warm" ? "Warm" : "Loading"}</span>}
                  <span className={`${styles.modelPill} ${pillClass(model)}`}>{String(modelType(model) || model?.type || mode).toUpperCase()}</span>
                </div>
              </div>
              <div className={styles.modelMeta}><span className={styles.modelKey}>Slug</span><span className={styles.modelValue}>{id || "Not listed"}</span></div>
              <div className={styles.modelMeta}><span className={styles.modelKey}>Pricing</span><span className={styles.modelValue}>{price(model)}</span></div>
              <div className={tierStyles.tierRow} aria-label="Service tiers">
                {tiers.map((option) => <span key={option} className={tierStyles.tierBadge}>{tierLabel(option)}</span>)}
              </div>
            </article>;
          })}
            </div>
          </div>
        ))}
      </section>

      {selected && catalogOwner === owner && <div className={styles.modelDetailOverlay} onClick={() => setSelected(null)}>
        <section ref={detailRef} className={styles.modelDetailTray} role="dialog" aria-modal="true" aria-labelledby="model-detail-title" onClick={(event) => event.stopPropagation()}>
          <button type="button" className={styles.modelDetailClose} onClick={() => setSelected(null)} aria-label="Close model details"><Icon name="x" size={18} /></button>
          <ModelArtwork key={modelId(selected)} model={selected} />
          <div className={styles.modelDetailContent}>
            <PublisherLogo model={selected} theme={theme} />
            <div className={styles.modelDetailHeader}><h2 className={styles.modelDetailName} id="model-detail-title">{displayName(selected)}</h2><span className={`${styles.modelPill} ${pillClass(selected)}`}>{String(modelType(selected) || selected?.type || detailMode).toUpperCase()}</span></div>
            {typeof selected.description === "string" && selected.description.trim() && <p className={styles.modelDetailDescription}>{selected.description.trim()}</p>}
            <div className={styles.modelMeta}><span className={styles.modelKey}>Slug</span><span className={styles.modelValue}>{detailSelector || "Not listed"}</span></div>
            <div className={styles.modelMeta}><span className={styles.modelKey}>Pricing</span><span className={styles.modelValue}>{tierPricingUnavailable ? "Tier pricing not published" : price(detailTierModel)}</span></div>
            {detailTierOptions.length > 0 && <div className={styles.modelMeta}><span className={styles.modelKey}>Service tier</span><div className={tierStyles.tierOptions} role="group" aria-label="Service tier">{detailTierOptions.map((option) => <button key={option} type="button" title={option === STANDARD_TIER ? "Use the model's default tier" : "Use this tier's routing and pricing"} aria-pressed={tier === option} className={tier === option ? tierStyles.tierActive : tierStyles.tierBtn} onClick={() => setTier(option)}>{tierLabel(option)}</button>)}</div></div>}
            <div className={styles.modelMeta}><span className={styles.modelKey}>Modalities</span><span className={styles.modelValue}>{Array.isArray(selected.input_modalities) && selected.input_modalities.length ? selected.input_modalities.map((v: string) => v.toUpperCase()).join(" / ") : "Configured model"}</span></div>
            <div className={styles.modelMeta}><span className={styles.modelKey}>Output</span><span className={styles.modelValue}>{Array.isArray(selected.output_modalities) && selected.output_modalities.length ? selected.output_modalities.map((v: string) => v.toUpperCase()).join(" / ") : "Not specified"}</span></div>
            {tier === STANDARD_TIER && <ModelProviders providers={selected.providers} theme={theme} />}
            {tier === STANDARD_TIER && <ModelDataPolicy policy={selected.data_policy} />}
            <div className={styles.row}><button type="button" onClick={() => launchPlayground(source, detailMode, detailSelector)} disabled={!session || !detailSelector}>Try in Playground</button></div>
          </div>
        </section>
      </div>}
    </div>
  );
}
