(() => {
  "use strict";
  const form=document.querySelector("#spark-calculator");
  if(!form)return;
  const cpu=document.querySelector("#spark-cpu");
  const memory=document.querySelector("#spark-memory");
  const minutes=document.querySelector("#spark-minutes");
  const output=document.querySelector("#spark-estimate");
  const fields=[cpu,memory,minutes];
  function estimate(){
    if(fields.some(field=>!field.validity.valid||!Number.isFinite(field.valueAsNumber))){
      output.textContent="—";return;
    }
    const cost=(cpu.valueAsNumber*0.000014+memory.valueAsNumber*0.0000045)*minutes.valueAsNumber*60;
    output.textContent="$"+cost.toFixed(5);
  }
  form.addEventListener("input",estimate);
  form.addEventListener("submit",event=>{event.preventDefault();estimate();});
  estimate();
})();
