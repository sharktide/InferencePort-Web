(() => {
  const dialog = document.getElementById("demo");
  const video = dialog?.querySelector("video");
  if (!video || typeof dialog.showModal !== "function") return;
  let opener;
  document.querySelectorAll("[data-demo-open]").forEach(trigger => {
    trigger.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || dialog.open) return;
      dialog.showModal();
      event.preventDefault();
      opener = trigger;
    });
  });
  dialog.querySelector("[data-demo-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => { video.pause(); opener?.focus(); opener = null; });
  document.addEventListener("visibilitychange", () => { if (document.hidden) video.pause(); });
})();
