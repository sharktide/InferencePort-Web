(() => {
  const diagram = document.querySelector(".route");
  const steps = diagram.querySelector(".route-steps");
  const options = diagram.querySelectorAll("button[data-path]");
  for (const button of options) {
    button.addEventListener("click", () => {
      diagram.dataset.path = button.dataset.path;
      for (const option of options) {
        option.setAttribute("aria-pressed", String(option === button));
      }
      steps.textContent = button.dataset.steps;
      steps.href = button.dataset.target;
    });
  }
})();
