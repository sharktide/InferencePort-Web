		function slug(m) {
			return m?.id || m?.upstream_id || m?.openrouter?.slug || "";
		}

		function modelType(m) {
			if (m?.type) return String(m.type);
			const o = Array.isArray(m?.output_modalities) ? m.output_modalities : [];
			// Same precedence as the console, including for multimodal outputs.
			if (o.includes("embedding")) return "embedding";
			if (o.includes("3d")) return "3d";
			if (o.includes("image")) return "image";
			if (o.includes("video")) return "video";
			if (o.includes("audio")) return "audio";
			return "text";
		}

		function pillClass(type) {
			switch (type) {
				case "text": return "pill-text";
				case "image": return "pill-image";
				case "video": return "pill-video";
				case "audio": return "pill-audio";
				case "embedding": return "pill-embedding";
				case "decision": return "pill-decision";
				case "realtime": return "pill-realtime";
				case "3D":
				case "3d": return "pill-3d";
				default: return "pill-text";
			}
		}

		function tagPillClass(tag) {
			switch (tag) {
				case "embedding": return "pill-embedding";
				case "decision": return "pill-decision";
				case "thinking": return "pill-thinking";
				case "tools": return "pill-tools";
				case "vision": return "pill-vision";
				default: return "pill-text";
			}
		}

		// Embeddings bill per million input tokens; realtime per million tokens by modality or per streamed audio hour.
		function formatEmbeddingPrice(m) {
			const rate = lowestListedPrice(m?.input_pricing_per_million_tokens, perMillionTokens(m?.pricing?.prompt));
			return rate === null ? null : `$${fmtRate(rate)}/M tokens`;
		}

		function formatRealtimePrice(m) {
			const rates = m?.realtime_pricing_per_million_tokens;
			const parts = [];
			if (rates && typeof rates === "object") {
				for (const [key, label] of [["audio_in", "Audio in"], ["audio_out", "Audio out"], ["text_in", "Text in"], ["text_out", "Text out"]]) {
					const rate = num(rates[key]);
					if (rate !== null) parts.push(`${label}: $${fmtRate(rate)}/M tokens`);
				}
			}
			const seconds = num(m?.input_price_per_second);
			if (seconds !== null) parts.push(`Audio: $${fmtRate(seconds * 3600)}/hour`);
			return parts.length ? parts.join(" · ") : null;
		}

		function num(v) {
			if (typeof v !== "number" && typeof v !== "string") return null;
			if (typeof v === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim())) return null;
			const n = typeof v === "number" ? v : Number(v.trim());
			return Number.isFinite(n) && n >= 0 ? n : null;
		}

		function lowestListedPrice(...rates) {
			const valid = rates.map(num).filter((n) => n !== null);
			if (!valid.length) return null;
			const positive = valid.filter((n) => n > 0);
			return Math.min(...(positive.length ? positive : valid));
		}

		function perMillionTokens(v) {
			const n = num(v);
			return n === null ? null : n * 1_000_000;
		}

		function fmtRate(v) {
			const s = v.toFixed(6);
			return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
		}

		// Cheapest job where a 3D model publishes a base rate plus add-ons.
		function componentFloor(m) {
			const groups = Array.isArray(m?.price_components) ? m.price_components : [];
			let total = 0;
			for (const group of groups) {
				const prices = (Array.isArray(group?.options) ? group.options : []).map((o) => num(o?.price));
				if (!prices.length || prices.includes(null)) return null;
				total += Math.min(...prices);
			}
			return groups.length ? Math.round(total * 1e6) / 1e6 : null;
		}

		function billingUnit(m) {
			if (typeof m?.billing_unit === "string" && m.billing_unit) return m.billing_unit;
			if (num(m?.price_per_1k_chars) != null) return "input_chars";
			if (num(m?.price_per_million_bytes) != null) return "input_bytes";
			if (num(m?.input_price_per_second) != null) return "input_seconds";
			if (num(m?.price_per_second) != null) return "seconds";
			return "";
		}

		// Audio models bill on four different units; pricing.request alone does
		// not say which one, so read billing_unit + the matching price key.
		function formatAudioPrice(m) {
			const pricing = m?.pricing || {};
			const unit = billingUnit(m);
			const chars = num(m?.price_per_1k_chars);
			const bytes = num(m?.price_per_million_bytes);
			const inputSec = num(m?.input_price_per_second);
			const outputSec = num(m?.price_per_second);
			const request = num(pricing.request);
			const input = Array.isArray(m?.input_modalities) ? m.input_modalities : [];

			// A generic request rate is not necessarily per 1k characters / M bytes.
			if (unit === "input_chars") return chars === null ? null : `$${fmtRate(chars)}/1k chars`;
			if (unit === "input_bytes") return bytes === null ? null : `$${fmtRate(bytes)}/M bytes`;
			if (unit === "input_seconds") {
				const rate = lowestListedPrice(inputSec, request);
				return rate === null ? null : `$${fmtRate(rate)}/input sec`;
			}
			if (unit === "seconds") {
				const rate = lowestListedPrice(outputSec, request);
				return rate === null ? null : `$${fmtRate(rate)}/sec`;
			}
			return request === null ? null : `$${fmtRate(request)}${input.includes("audio") ? "/input sec" : "/sec"}`;
		}

		function tokenPriceParts(p) {
			const parts = [];
			const input = perMillionTokens(p.prompt);
			const output = perMillionTokens(p.completion);
			if (input !== null) parts.push(`In: $${fmtRate(input)}/M tokens`);
			if (output !== null) parts.push(`Out: $${fmtRate(output)}/M tokens`);
			const tp = p.token_pricing || {};
			for (const [key, label] of [["text_in", "Text"], ["image_in", "Img In"], ["image_out", "Img Out"]]) {
				const rate = num(tp[key]);
				if (rate !== null) parts.push(`${label}: $${fmtRate(rate)}/M tokens`);
			}
			return parts;
		}

		function tokenStartingRates(p) {
			const tp = p.token_pricing || {};
			return [perMillionTokens(p.prompt), perMillionTokens(p.completion), num(tp.text_in), num(tp.image_in), num(tp.image_out)];
		}

		function formatModelPrice(m) {
			const type = modelType(m).toLowerCase();
			if (type === "embedding" || type === "decision") return formatEmbeddingPrice(m);
			if (type === "realtime") return formatRealtimePrice(m);
			const p = m?.pricing || {};
			const parts = [];
			if (type === "audio") {
				const audio = formatAudioPrice(m);
				if (audio) parts.push(audio);
			} else if (type === "image") {
				const image = num(p.image);
				const request = num(p.request);
				if (image !== null) parts.push(`$${fmtRate(image)}/gen`);
				if (request !== null) parts.push(`$${fmtRate(request)}/request`);
			} else if (type === "3d" && componentFloor(m) !== null) {
				parts.push(`From $${componentFloor(m).toFixed(3).replace(/0$/, "")}/model + add-ons`);
			} else if (type === "3d") {
				const values = m?.price_tiers && typeof m.price_tiers === "object" ? Object.values(m.price_tiers).map(num).filter((v) => v !== null) : [];
				if (values.length) {
					const min = Math.min(...values);
					const max = Math.max(...values);
					parts.push(min === max ? `$${min.toFixed(4)}/model` : `$${min.toFixed(2)}-$${max.toFixed(2)}/model`);
				}
				const request = num(p.request);
				if (request !== null) parts.push(`${parts.length ? "Request: " : ""}$${request.toFixed(4)}/model`);
			} else if (type === "video") {
				const rate = lowestListedPrice(p.request, m?.price_per_second);
				if (rate !== null) parts.push(`$${fmtRate(rate)}/sec`);
			}
			parts.push(...tokenPriceParts(p));
			if (!["audio", "image", "3d", "video"].includes(type)) {
				const request = num(p.request);
				if (request !== null) parts.push(`$${fmtRate(request)}/request`);
			}
			return parts.length ? parts.join(" · ") : null;
		}

		function formatPrice(m) {
			return formatModelPrice(m) || "Pricing unavailable";
		}

		// Starting list price in USD in the model's native billing unit.
		// Never infer that missing prices (including local models) are free.
		function modelStartingPrice(m) {
			const p = m?.pricing || {};
			const type = modelType(m).toLowerCase();
			if (type === "embedding" || type === "decision") {
				return lowestListedPrice(m?.input_pricing_per_million_tokens, perMillionTokens(p.prompt));
			}
			if (type === "realtime") {
				const rates = m?.realtime_pricing_per_million_tokens || {};
				const secs = num(m?.input_price_per_second);
				return lowestListedPrice(rates.text_in, rates.audio_in, rates.text_out, rates.audio_out, secs === null ? null : secs * 3600);
			}
			const tokens = tokenStartingRates(p);
			if (type === "audio") {
				const unit = billingUnit(m);
				if (unit === "input_chars") return lowestListedPrice(m?.price_per_1k_chars, ...tokens);
				if (unit === "input_bytes") return lowestListedPrice(m?.price_per_million_bytes, ...tokens);
				if (unit === "input_seconds") return lowestListedPrice(m?.input_price_per_second, p.request, ...tokens);
				if (unit === "seconds") return lowestListedPrice(m?.price_per_second, p.request, ...tokens);
				return lowestListedPrice(p.request, ...tokens);
			}
			if (type === "3d") {
				const floor = componentFloor(m);
				if (floor !== null) return floor;
				const tiers = m?.price_tiers && typeof m.price_tiers === "object" ? Object.values(m.price_tiers) : [];
				return lowestListedPrice(...tiers, p.request, ...tokens);
			}
			if (type === "image") return lowestListedPrice(p.image, p.request, ...tokens);
			if (type === "video") return lowestListedPrice(p.request, m?.price_per_second, ...tokens);
			return lowestListedPrice(p.request, ...tokens);
		}

		// Also used inside attributes, so quotes must be escaped too.
		function escapeHtml(value) {
			return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
		}

		function isDarkMode() {
			return document.documentElement.getAttribute("data-theme") === "dark";
		}

		document.addEventListener("ip-theme-change", () => {
			document.querySelectorAll(".publisher-logo, .provider-logo-image").forEach((logo) => {
				const src = logo.getAttribute("src") || "";
				if (!src.startsWith("https://cdn.brandfetch.io/")) return;
				const url = new URL(src);
				if (isDarkMode()) url.searchParams.set("theme", "dark");
				else url.searchParams.delete("theme");
				logo.src = url.toString();
			});
		});
		function publisherLogoUrl(publisherUrl) {
			if (!publisherUrl) return "";
			if (publisherUrl === "inferenceport.ai") return "https://dpixehhdbtzsbckfektd.supabase.co/storage/v1/object/public/general/inferenceport-ai-logo.png";
			const theme = isDarkMode() ? "&theme=dark" : "";
			return `https://cdn.brandfetch.io/${encodeURIComponent(publisherUrl)}?c=1idhv9JFxNDhJr50XTx${theme}`;
		}

		function serviceTierNames(m) {
			const seen = new Set();
			const names = ["standard"];
			for (const value of Array.isArray(m?.service_tiers) ? m.service_tiers : []) {
				if (typeof value !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(value) || value === "standard" || value === "auto" || value === "default" || seen.has(value)) continue;
				seen.add(value);
				names.push(value);
			}
			return names;
		}

		function tierLabel(tier) {
			return tier === "standard" ? "Standard" : tier.charAt(0).toUpperCase() + tier.slice(1);
		}

		// Filled from /models/index.json, so a card never links to a missing page.
		let modelPages = {};
		function setModelPages(pages) { modelPages = pages && typeof pages === "object" ? pages : {}; }
		function modelPagePath(m) {
			const path = Object.prototype.hasOwnProperty.call(modelPages, m?.id) ? modelPages[m.id] : "";
			return typeof path === "string" && path.startsWith("/models/") ? path : "";
		}

		function renderCloudCard(m) {
			const type = modelType(m);
			const displayName = m.name || m.id || "Unnamed model";
			const displaySlug = slug(m) || "—";
			const price = formatPrice(m);
			const modelId = (slug(m) || displayName).toLowerCase().replace(/\//g, "_");
			const imgUrl = `https://huggingface.co/buckets/inferenceport-ai/model-info/resolve/compressed/${encodeURIComponent(modelId)}.webp?download=true`;

			const card = document.createElement("div");
			card.className = "model-card";
			card.id = "model-" + modelId;

			card.innerHTML = `
				<img class="model-card-image" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(displayName)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
				<div class="model-card-image-placeholder" style="display:none;">${escapeHtml(displayName)}</div>
				<div class="model-card-content">
					${m.publisher_url ? `<div class="publisher-row"><img class="publisher-logo" src="${escapeHtml(publisherLogoUrl(m.publisher_url))}" alt="" loading="lazy" onerror="this.style.display='none'" /></div>` : ""}
					<div class="model-card-top">
						<span class="model-card-name">${escapeHtml(displayName)}</span>
						<div>
							<span class="model-pill pill-p2g">PAY-TO-GO</span>
							<span class="model-pill ${pillClass(type)}">${escapeHtml(String(m.type || type).toUpperCase())}</span>
						</div>
					</div>
						<div class="model-meta">
							<span class="model-key">Model ID</span>
							<span class="model-value">${escapeHtml(displaySlug)}</span>
						</div>
						<div class="model-meta">
							<span class="model-key">Starting price</span>
							<span class="model-value">${escapeHtml(price)}</span>
						</div>
						<a href="https://console.inferenceport.ai" target="_blank" rel="noopener" class="btn-card-action btn-console">Open console</a>
					</div>
				<div class="model-card-tiers" aria-label="Service tiers">
					${serviceTierNames(m).map((tier) => `<span class="tier-pill">${escapeHtml(tierLabel(tier))}</span>`).join("")}
				</div>
				`;

			// Only a plain host name becomes a link.
			const publisherLogo = card.querySelector(".publisher-logo");
			if (publisherLogo && /^[a-z0-9.-]+$/i.test(m.publisher_url)) {
				publisherLogo.addEventListener("click", () => { window.location.href = `https://${m.publisher_url}`; });
			}

			if (typeof m.description === "string" && m.description.trim()) {
				const description = document.createElement("p");
				description.className = "model-card-description";
				description.textContent = m.description;
				card.querySelector(".model-card-top").after(description);
			}

			const pagePath = modelPagePath(m);
			if (pagePath) {
				const page = document.createElement("a");
				page.className = "model-card-page";
				page.href = pagePath;
				page.textContent = "Pricing and API details";
				card.querySelector(".btn-console").before(page);
			}

			const disclosure = window.InferencePortMarketplaceProviders.createProviderDisclosure(m.providers);
			if (disclosure) card.querySelector(".btn-console").before(disclosure);
			const dataPolicy = window.InferencePortMarketplaceProviders.createDataPolicy(m.data_policy);
			if (dataPolicy) card.querySelector(".btn-console").before(dataPolicy);
			return card;
		}

