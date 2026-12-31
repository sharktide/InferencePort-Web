class IpNavbar extends HTMLElement {
	connectedCallback() {
		const active = this.getAttribute("active") || "";
		const on = (...ids) => (ids.includes(active) ? " active" : "");
		const current = (...ids) => ids.includes(active) ? ' aria-current="page"' : "";
		const ART = {
      api:"model-api", agents:"agents", council:"nav-council", deploy:"deployments",
      buckets:"buckets", cli:"nav-cli", app:"nav-desktop", chat:"lightning",
      catalog:"nav-catalog", tools:"nav-tools", shield:"shield",
      orgs:"nav-organizations", console:"nav-console"
    };
		const mi = (href, ic, cls, title, desc, ...ids) => {
      const asset = ids.includes("sparkboxes") ? "sparkboxes"
        : ids.includes("ipai-3") ? "ipai-3" : ART[ic];
      const preview = `<img src="/img/motion/${asset}.webp" alt="" width="38" height="38" decoding="async">`;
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
					<button class="ipn-link ipn-dd${on("platform", "install", "lightning", "shield", "solutions", "ipx", "tools", "decision", "ipai-3", "ip3d", "sparkboxes")}" type="button" aria-expanded="false">Products ${CARET}</button>
					<div class="ipn-menu">
						<div class="ipn-mega">
							<div class="ipn-col"><h5>Models &amp; agents</h5>
								${mi("/index.html#api","api","c-api","Model API","Hosted models across eight modalities.", "model-api")}
								${mi("/ipai-3.html","chat","c-chat","IPAI-3","Adaptive models powered by Helix.", "ipai-3")}
								${mi("/ip3d.html","api","c-api","IP3D","Our own 3D generation system.", "ip3d")}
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
