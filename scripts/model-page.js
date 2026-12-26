/* Progressive enhancement for /models/ pages. Everything is readable without it. */
(function () {
  "use strict";

  function copy(button, text) {
    const label = button.textContent;
    navigator.clipboard.writeText(text).then(
      () => { button.textContent = "Copied"; },
      () => { button.textContent = "Copy failed"; },
    ).finally(() => setTimeout(() => { button.textContent = label; }, 1500));
  }

  if (navigator.clipboard) {
    document.querySelectorAll("[data-copy]").forEach((button) => {
      button.hidden = false;
      button.addEventListener("click", () => copy(button, button.dataset.copy));
    });
  }

  document.querySelectorAll(".mp-samples").forEach((samples) => {
    const blocks = [...samples.querySelectorAll(".mp-code")];
    if (!blocks.length) return;
    const tabs = document.createElement("div");
    tabs.className = "mp-tabs";
    let current = blocks[0];
    const buttons = blocks.map((block) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = block.querySelector("h3").textContent;
      button.addEventListener("click", () => show(block));
      tabs.append(button);
      return button;
    });
    function show(block) {
      current = block;
      blocks.forEach((b, i) => {
        b.hidden = b !== block;
        buttons[i].setAttribute("aria-pressed", String(b === block));
      });
    }
    if (navigator.clipboard) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mp-copy";
      button.textContent = "Copy code";
      button.addEventListener("click", () => copy(button, current.querySelector("code").textContent));
      tabs.append(button);
    }
    samples.prepend(tabs);
    samples.classList.add("is-tabbed");
    show(current);
  });

  const search = document.getElementById("mp-search");
  if (!search) return;
  search.closest("label").hidden = false;
  const status = document.getElementById("mp-search-status");
  search.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll("[data-model-group]").forEach((group) => {
      let visible = 0;
      group.querySelectorAll("tr[data-search]").forEach((row) => {
        row.hidden = !row.dataset.search.includes(query);
        if (!row.hidden) visible += 1;
      });
      group.hidden = !visible;
      shown += visible;
    });
    status.textContent = query ? `${shown} model${shown === 1 ? "" : "s"} match` : "";
  });
})();
