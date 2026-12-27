/* Progressive enhancement for /models/ pages. Everything is readable without it. */
(function () {
  "use strict";

  // Remote logos and art sit on top of a letter; drop any that fail to load.
  const failed = (img) => img.remove();
  document.querySelectorAll("img[data-remote]").forEach((img) => {
    if (img.complete && img.naturalWidth === 0 && img.loading !== "lazy") failed(img);
    else img.addEventListener("error", () => failed(img), { once: true });
  });

  function themeLogos() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    document.querySelectorAll("img[data-logo]").forEach((img) => {
      if (!img.src.startsWith("https://cdn.brandfetch.io/")) return;
      const url = new URL(img.src);
      if (dark) url.searchParams.set("theme", "dark");
      else url.searchParams.delete("theme");
      if (url.toString() !== img.src) img.src = url.toString();
    });
  }
  themeLogos();
  document.addEventListener("ip-theme-change", themeLogos);

  function copy(text, done) {
    navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
  }

  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!navigator.clipboard) return;
      copy(button.dataset.copy, (ok) => {
        const code = button.querySelector("code");
        code.textContent = ok ? "Copied" : "Copy failed";
        button.classList.toggle("is-copied", ok);
        setTimeout(() => {
          code.textContent = button.dataset.copy;
          button.classList.remove("is-copied");
        }, 1400);
      });
    });
  });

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
      button.addEventListener("click", () => copy(current.querySelector("code").textContent, (ok) => {
        button.textContent = ok ? "Copied" : "Copy failed";
        setTimeout(() => { button.textContent = "Copy code"; }, 1400);
      }));
      tabs.append(button);
    }
    samples.prepend(tabs);
    samples.classList.add("is-tabbed");
    show(current);
  });

  // Cost calculator: log-scale sliders over the coefficients written at build time.
  const round = (value) => {
    if (value < 100) return Math.round(value);
    const step = 10 ** (Math.floor(Math.log10(value)) - 1);
    return Math.round(value / step) * step;
  };
  const money = (value) => {
    if (value === 0) return "$0";
    const decimals = value >= 1 ? 2 : Math.min(8, 1 - Math.floor(Math.log10(value)));
    return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, decimals) });
  };

  document.querySelectorAll("[data-calc]").forEach((calc) => {
    let spec;
    try { spec = JSON.parse(calc.dataset.calc); } catch { return; }
    const box = calc.querySelector(".mp-calc-inputs");
    const total = calc.querySelector(".mp-calc-total output");
    const values = {};
    const update = () => {
      total.textContent = money(spec.terms.reduce((sum, [coefficient, ...keys]) => sum + keys.reduce((product, key) => product * values[key], coefficient), 0));
    };
    // Parameter choices: one button per option, the price added for each model.
    (spec.choices || []).forEach((choice) => {
      values[choice.key] = choice.value;
      if (choice.options.length < 2) return;
      const group = document.createElement("fieldset");
      const name = document.createElement("legend");
      name.textContent = choice.label;
      group.append(name);
      choice.options.forEach((option) => {
        const label = document.createElement("label");
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `mp-${choice.key}`;
        radio.checked = option.standard;
        radio.addEventListener("change", () => {
          values[choice.key] = option.price;
          update();
        });
        const text = document.createElement("span");
        text.textContent = option.label;
        label.append(radio, text);
        group.append(label);
      });
      box.append(group);
    });
    spec.inputs.forEach((input) => {
      values[input.key] = input.value;
      const log = input.max / input.min > 50;
      const toSlider = (v) => (log ? (Math.log(v / input.min) / Math.log(input.max / input.min)) * 1000 : v);
      const fromSlider = (s) => (log ? round(input.min * (input.max / input.min) ** (s / 1000)) : Number(s));
      const label = document.createElement("label");
      const name = document.createElement("span");
      name.textContent = input.label;
      const shown = document.createElement("output");
      shown.textContent = input.value.toLocaleString("en-US");
      const range = document.createElement("input");
      range.type = "range";
      range.min = log ? 0 : input.min;
      range.max = log ? 1000 : input.max;
      range.step = 1;
      range.value = toSlider(input.value);
      const fill = () => range.style.setProperty("--fill", `${((range.value - range.min) / (range.max - range.min || 1)) * 100}%`);
      fill();
      range.addEventListener("input", () => {
        fill();
        values[input.key] = fromSlider(range.value);
        shown.textContent = values[input.key].toLocaleString("en-US");
        range.setAttribute("aria-valuetext", shown.textContent);
        update();
      });
      range.setAttribute("aria-valuetext", shown.textContent);
      label.append(name, shown, range);
      box.append(label);
    });
    box.hidden = false;
    calc.classList.add("is-live");
  });

  // Mark the section tab for whatever is on screen.
  const tabs = [...document.querySelectorAll('.mp-nav a[href^="#"]')];
  if (tabs.length) {
    const targets = tabs.map((tab) => document.getElementById(tab.getAttribute("href").slice(1)));
    let waiting = false;
    const mark = () => {
      waiting = false;
      let active = -1;
      targets.forEach((target, i) => { if (target && !target.hidden && target.getBoundingClientRect().top < 180) active = i; });
      tabs.forEach((tab, i) => tab.classList.toggle("is-active", i === active));
    };
    window.addEventListener("scroll", () => {
      if (!waiting) { waiting = true; requestAnimationFrame(mark); }
    }, { passive: true });
    mark();
  }
})();
