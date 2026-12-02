(() => {
  const root = document.querySelector(".lp-flow-demo");
  if (!root) return;
  const scenarios = {
    support: {
      input: "Customer asks a question", output: "Support reply and saved export",
      steps: [
        ["AI Shield", "Check the message", "AI Shield checks the message", "Your application calls Shield and decides whether to proceed based on the returned result. You do not need a separate moderation provider.", "#shield"],
        ["Managed agents", "Generate a response", "A managed agent prepares the reply", "Configure the agent's instructions, backing model and tools in InferencePort rather than maintaining your own agent runtime.", "#agents"],
        ["Buckets", "Save an approved export", "Buckets stores an approved export", "Your application chooses what to save and writes it to S3-compatible storage in the same workspace.", "#buckets"]
      ]
    },
    media: {
      input: "User requests an image", output: "Generated image and stored asset",
      steps: [
        ["AI Shield", "Check the prompt", "Check the prompt before generation", "Call Shield to assess the request and apply your application's moderation policy.", "#shield"],
        ["Model API", "Generate an image", "Generate through the unified API", "Choose a catalog image model without opening a separate account with its provider. Use the published image endpoint and model ID.", "#api"],
        ["Buckets", "Store the image", "Keep generated assets in your workspace", "Write the result to Buckets using its S3 credentials rather than integrating another storage vendor.", "#buckets"]
      ]
    },
    deploy: {
      input: "Application needs an open model", output: "Inference from a deployed model",
      steps: [
        ["Deployments", "Provision the model", "Deploy the model on demand", "Select an available open model and create a managed deployment instead of provisioning model-serving infrastructure yourself.", "#deploy"],
        ["Model API", "Send inference requests", "Call the deployed model", "Once the deployment is ready, use its assigned model ID with the model API.", "#api"],
        ["Console", "Review usage", "Monitor usage in the same workspace", "Review deployment and request charges and configure access controls for your team.", "#console"]
      ]
    }
  };
  const controls = [...root.querySelectorAll("[data-flow]")];
  const steps = [...root.querySelectorAll("[data-flow-step]")];
  const stage = root.querySelector(".lp-flow-stage");
  let selected = "support";
  function selectStep(index) {
    const item = scenarios[selected].steps[index];
    steps.forEach((button,i) => button.setAttribute("aria-pressed", String(i === index)));
    root.querySelector("[data-flow-detail-title]").textContent = item[2];
    root.querySelector("[data-flow-detail-copy]").textContent = item[3];
    root.querySelector("[data-flow-link]").href = item[4];
  }
  function selectFlow(key) {
    if (!Object.prototype.hasOwnProperty.call(scenarios,key)) return;
    selected = key;
    const flow = scenarios[key];
    controls.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.flow === key)));
    root.querySelector("[data-flow-input]").textContent = flow.input;
    root.querySelector("[data-flow-output]").textContent = flow.output;
    steps.forEach((button,i) => {
      button.querySelector("strong").textContent = flow.steps[i][0];
      button.querySelector("small").textContent = flow.steps[i][1];
    });
    selectStep(0);
    stage.classList.toggle("is-tracing");
  }
  controls.forEach(button => button.addEventListener("click", () => selectFlow(button.dataset.flow)));
  steps.forEach((button,i) => { button.disabled = false; button.addEventListener("click", () => selectStep(i)); });
  root.querySelector(".lp-flow-controls").hidden = false;
})();
