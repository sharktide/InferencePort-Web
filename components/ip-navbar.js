class IpNavbar extends HTMLElement {
	connectedCallback() {
		const active = this.getAttribute("active") || "";
		const on = (...ids) => (ids.includes(active) ? " active" : "");
		const current = (...ids) => ids.includes(active) ? ' aria-current="page"' : "";
		const IC = {
		api: `<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>`,
		agents: `<rect x="4" y="8" width="16" height="11"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/>`,
		council: `<circle cx="12" cy="6" r="2.6"/><circle cx="5.5" cy="17" r="2.6"/><circle cx="18.5" cy="17" r="2.6"/><path d="M10.6 8.4L7 14.5M13.4 8.4L17 14.5M8.2 17h7.6"/>`,
		deploy: `<rect x="3" y="4" width="18" height="6"/><rect x="3" y="14" width="18" height="6"/><path d="M7 7h.01M7 17h.01"/>`,
		buckets: `<path d="m3 7 9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>`,
		cli: `<rect x="3" y="4" width="18" height="16"/><path d="M7 9l3 3-3 3M12 15h5"/>`,
		app: `<rect x="3" y="4" width="18" height="12"/><path d="M8 20h8M12 16v4"/>`,
		chat: `<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>`,
		catalog: `<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>`,
		tools: `<rect x="3" y="7" width="18" height="13" rx="1"/><path d="M9 7V4h6v3M3 12h18M9 11v3m6-3v3"/>`,
		shield: `<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>`,
		orgs: `<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5.5a3 3 0 010 5.8M18 14.5c1.9.8 3 2.8 3 5.5"/>`,
		console: `<rect x="3" y="3" width="18" height="18"/><path d="M9 3v18M13 9h5M13 14h5"/>`,
	};
		const mi = (href, ic, cls, title, desc, ...ids) => {
      const art = ["sparkboxes", "ipai-3", "shield", "agents", "deployments", "model-api"].find(id => ids.includes(id))
        || ({buckets:"buckets"}[ic]);
      const asset = art || (ids.includes("lightning") ? "lightning" : null);
      const preview = asset ? `<img src="/img/motion/${asset}.webp" alt="" width="38" height="38">` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${IC[ic]}</svg>`;
      return `<a class="ipn-m ${cls}${on(...ids)}" href="${href}"${current(...ids)}><span class="ipn-ic">${preview}</span><div><b>${title}</b><span>${desc}</span></div></a>`;
    };
		const MARK = `<svg class="ipn-mark" viewBox="170 30 320 565" fill="#FCD704" aria-hidden="true"><path d="M320 45h145L352 233h121L183 580l105-252H183z"/></svg>`;
		const CARET = `<svg class="ipn-caret" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1 3l4 4 4-4" stroke="currentColor" stroke-width="1.5"/></svg>`;
		const themeButton = (placement) => `<button type="button" class="ipn-theme ipn-theme-${placement}" data-site-theme-toggle aria-label="Dark mode" aria-pressed="false" title="Switch to dark mode">
			<svg class="ipn-theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z"/></svg>
			<svg class="ipn-theme-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>
		</button>`;

		this.innerHTML = `
<header class="ipn" id="ipn">
	<div class="ipn-bar">
		<a class="ipn-brand" href="/index.html" aria-label="InferencePort AI home">${MARK}<span>InferencePort <em>AI</em></span></a>
		${themeButton("mobile")}
		<button class="ipn-burger" type="button" aria-label="Toggle navigation" aria-expanded="false" aria-controls="ipn-panel"><span></span></button>
		<div class="ipn-panel" id="ipn-panel">
			<ul class="ipn-links">
				<li class="ipn-item">
					<button class="ipn-link ipn-dd${on("platform", "install", "lightning", "shield", "solutions", "ipx", "tools", "decision", "ipai-3", "sparkboxes")}" type="button" aria-expanded="false">Products ${CARET}</button>
					<div class="ipn-menu">
						<div class="ipn-mega">
							<div class="ipn-col"><h5>Models &amp; agents</h5>
								${mi("/index.html#api","api","c-api","Model API","Hosted models across eight modalities.", "model-api")}
								${mi("/ipai-3.html","chat","c-chat","IPAI-3","Adaptive models powered by Helix.", "ipai-3")}
								${mi("/index.html#agents","agents","c-console","Managed Agents","Host agents with tool execution.", "agents")}
								${mi("/marketplace.html","catalog","c-app","Model Catalog","Browse cloud and local models.", "marketplace")}
							</div>
							<div class="ipn-col"><h5>Compute &amp; storage</h5>
								${mi("/index.html#deploy","deploy","c-org","Model Deployments","Deploy open models on demand.", "deployments")}
								${mi("/sparkboxes.html","deploy","c-org","Sparkboxes","Serverless CPU model hosting.", "sparkboxes")}
								${mi("/index.html#buckets","buckets","c-buckets","Buckets (Preview)","S3-compatible object storage.")}
							</div>
							<div class="ipn-col"><h5>Tools &amp; apps</h5>
								${mi("/lightning.html","chat","c-chat","Lightning Chat","Fast hosted AI chat.", "lightning")}
								${mi("/install.html","app","c-app","Desktop App","Run local models and tools.", "install")}
								${mi("/ipx.html","cli","c-api","ipx CLI","Use the platform from terminal and CI.", "ipx")}
								${mi("/index.html#council","council","c-console","Council MCP","Model answers reviewed by a council.", "council")}
								${mi("/tools.html","tools","c-app","Tools Registry","Discover desktop-compatible tools.", "tools")}
							</div>
							<div class="ipn-col"><h5>Security &amp; workspace</h5>
								${mi("/shield.html","shield","c-shield","AI Shield","Abuse and prompt-attack detection.", "shield")}
								${mi("/platform.html#organizations","orgs","c-org","Organizations","Team billing, budgets and policy.")}
								${mi("/console","console","c-console","Developer Console","Manage keys, credits and usage.")}
								<a class="ipn-all" href="/platform.html">Platform guide &rarr;</a>
							</div>
						</div>
					</div>
				</li>
				<li><a class="ipn-link${on("marketplace")}"${current("marketplace")} href="/marketplace.html">Models</a></li>
				<li><a class="ipn-link${on("pricing")}"${current("pricing")} href="/pricing.html">Pricing</a></li>
				<li><a class="ipn-link${on("security")}"${current("security")} href="/security.html">Security</a></li>
				<li><a class="ipn-link" href="https://docs.inferenceport.ai" target="_blank" rel="noopener">Docs</a></li>
			</ul>
			<div class="ipn-right">
				${themeButton("desktop")}
				<a class="ipn-ghost" href="/platform.html">Platform guide</a>
				<a class="ipn-cta" href="/console">Open console</a>
			</div>
		</div>
	</div>
</header>
<script data-goatcounter="https://ipai.goatcounter.com/count"
        async src="//gc.zgo.at/count.js"></script>
`;
		this.querySelectorAll("[data-site-theme-toggle]").forEach((button) => {
			button.addEventListener("click", () => window.InferencePortSiteTheme?.toggle());
		});
		window.InferencePortSiteTheme?.syncButtons();
		const root = this.querySelector("#ipn");
		const burger = this.querySelector(".ipn-burger");
		burger.addEventListener("click", () => {
			const open = root.classList.toggle("open");
			burger.setAttribute("aria-expanded", String(open));
		});
		const dd = this.querySelector(".ipn-dd");
		const item = dd.closest(".ipn-item");
		dd.addEventListener("click", () => {
			const open = item.classList.toggle("open");
			dd.setAttribute("aria-expanded", String(open));
		});
		document.addEventListener("click", (e) => {
			if (!item.contains(e.target)) {
				item.classList.remove("open");
				dd.setAttribute("aria-expanded", "false");
			}
		});
		const closeMenu = (restoreFocus = false) => {
			item.classList.remove("open");
			dd.setAttribute("aria-expanded", "false");
			if (restoreFocus) dd.focus();
		};
		const closePanel = (restoreFocus = false) => {
			root.classList.remove("open");
			burger.setAttribute("aria-expanded", "false");
			if (restoreFocus) burger.focus();
		};
		this.addEventListener("keydown", (e) => {
			if (e.key !== "Escape") return;
			if (item.classList.contains("open") || item.contains(document.activeElement)) closeMenu(true);
			if (root.classList.contains("open")) closePanel(true);
		});
	}
}

customElements.define("ip-navbar", IpNavbar);
