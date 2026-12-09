document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("available-models");
  const status = document.getElementById("ipai-market-status");
  const ids = ["ipai-3-flash", "ipai-3-pro", "ipai-3-max", "ipai-3-ultra"];
  try {
    const response = await fetch("https://us-east-2.api.inferenceport.ai/v1/models");
    if (!response.ok) throw new Error("Catalog unavailable");
    const {data} = await response.json();
    if (!Array.isArray(data)) throw new Error("Invalid catalog");
    const cards = ids.map(id => data.find(m => m.is_ready !== false && (slug(m) === id || slug(m) === "inferenceport-ai/" + id)));
    grid.replaceChildren(...cards.filter(Boolean).map(renderCloudCard));
    status.textContent = cards.every(Boolean) ? "" : "Some IPAI-3 listings are currently unavailable. See the marketplace for current availability.";
  } catch {
    status.textContent = "Live listings could not be loaded. Browse the marketplace for current availability.";
  }
});
