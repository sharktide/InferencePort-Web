/* IPAI-3 architectural demo — illustrative paths, not actual inference traces. */
(() => {
  "use strict";
  const scenarios = {
    simple: {
      prompt: "Summarize a short paragraph in two sentences.",
      domain: "Language / low difficulty",
      budget: "Minimal compute",
      path: ["Understand request", "Respond"],
      explanation: "Straightforward tasks receive efficient responses."
    },
    reasoning: {
      prompt: "Work through a multi-step probability problem and justify the result.",
      domain: "Math / verification",
      budget: "Selective escalation",
      path: ["Understand", "Reason", "Review"],
      explanation: "Demanding reasoning tasks benefit from additional review."
    },
    complex: {
      prompt: "Design a queue worker, implement it, and evaluate failure recovery.",
      domain: "Programming / multi-part",
      budget: "More test-time compute",
      path: ["Understand", "Collaborate", "Review", "Respond"],
      explanation: "Complex projects benefit from collaborative intelligence and verification."
    }
  };
  const buttons = Array.from(document.querySelectorAll("[data-ipai-scenario]"));
  const prompt = document.getElementById("ipai-scenario-prompt");
  const domain = document.getElementById("ipai-scenario-domain");
  const budget = document.getElementById("ipai-scenario-budget");
  const path = document.getElementById("ipai-scenario-path");
  const explanation = document.getElementById("ipai-scenario-explanation");
  if (buttons.length && prompt && domain && budget && path && explanation) {
    function select(key) {
      const example = Object.prototype.hasOwnProperty.call(scenarios, key) ? scenarios[key] : scenarios.simple;
      buttons.forEach((button) => {
        const selected = button.dataset.ipaiScenario === key;
        button.classList.toggle("is-active", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      prompt.textContent = example.prompt;
      domain.textContent = example.domain;
      budget.textContent = example.budget;
      path.replaceChildren(...example.path.map((step) => {
        const item = document.createElement("li");
        item.textContent = step;
        return item;
      }));
      explanation.textContent = example.explanation;
    }
    buttons.forEach(button => button.addEventListener("click", () => select(button.dataset.ipaiScenario)));
  }
  const copy = document.getElementById("ipai-copy");
  const code = document.getElementById("ipai-code");
  const status = document.getElementById("ipai-copy-status");
  if (copy && code && status) {
    copy.addEventListener("click", async () => {
      const value = code.textContent || "";
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
        await navigator.clipboard.writeText(value);
        status.textContent = "Example copied.";
      } catch {
        status.textContent = "Clipboard unavailable. Select the example and copy it manually.";
      }
    });
  }
})();
