/* Local illustration only: no deployment requests or timing claims. */
(() => {
  "use strict";
  const machine=document.querySelector(".spark-machine");
  if(!machine)return;
  const running=machine.querySelector("#spark-running");
  const sleeping=machine.querySelector("#spark-sleeping");
  const body=machine.querySelector(".spark-machine-body");
  const controls=machine.querySelector(".spark-wake-controls");
  const button=machine.querySelector(".spark-wake-button");
  const message=machine.querySelector(".spark-wake-message");
  function update(){
    body.classList.remove("is-requested");
    message.textContent=sleeping.checked?"Ready to resume on request.":"Runtime active.";
  }
  sleeping.addEventListener("change",update);
  running.addEventListener("change",update);
  button.addEventListener("click",()=>{
    const wasSleeping=sleeping.checked;
    running.checked=true;
    running.dispatchEvent(new Event("change",{bubbles:true}));
    // Restart the decorative inbound signal for each example request.
    body.classList.remove("is-requested");
    void body.offsetWidth;
    body.classList.add("is-requested");
    message.textContent=wasSleeping?"Saved state restored · request processing.":"Request received · processing.";
  });
  controls.hidden=false;
  update();
})();
