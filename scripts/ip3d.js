/* IP3D product page: interactive GLB previews. The 3D library loads only when the viewer comes near the screen. */
(() => {
  "use strict";

  const LIBRARY = "/scripts/vendor/ip3d-three.min.js";
  /* On phones and data saver, bigger files wait for a tap. */
  const ASK_FIRST_BYTES = 6 * 1024 * 1024;

  const byId = (id) => document.getElementById(id);

  const copy = byId("ip3d-copy");
  if (copy) {
    copy.addEventListener("click", async () => {
      const status = byId("ip3d-copy-status");
      try {
        await navigator.clipboard.writeText(byId("ip3d-code").textContent || "");
        status.textContent = "Example copied.";
      } catch {
        status.textContent = "Clipboard unavailable. Select the example and copy it manually.";
      }
    });
  }

  const viewer = byId("ip3d-viewer");
  const canvas = byId("ip3d-canvas");
  const items = Array.from(document.querySelectorAll(".ip3d-gallery button"));
  if (!viewer || !canvas || !items.length) return;

  const status = byId("ip3d-status");
  const progress = byId("ip3d-progress");
  const bar = progress.firstElementChild;
  const loadButton = byId("ip3d-load");
  const spinButton = byId("ip3d-spin");
  const fullButton = byId("ip3d-full");
  const activate = byId("ip3d-activate");
  const release = byId("ip3d-release");
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let current = items[0];
  let mode = "textured";
  let spinning = !calm;
  let visible = false;
  let started = null;
  let three = null;
  let request = 0;

  const say = (text) => { status.textContent = text; };

  function setSpin(on) {
    spinning = on;
    spinButton.setAttribute("aria-pressed", String(on));
    if (three) {
      three.controls.autoRotate = on;
      draw();
    }
  }

  /* ---------- Scene ---------- */

  async function start() {
    say("Loading the 3D viewer…");
    const lib = await import(LIBRARY);
    let renderer;
    try {
      renderer = new lib.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (error) {
      say("This browser can't show 3D here. Try another browser or device.");
      throw error;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = lib.NeutralToneMapping;

    const scene = new lib.Scene();
    const pmrem = new lib.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new lib.RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new lib.PerspectiveCamera(32, 1, 0.01, 100);
    const controls = new lib.OrbitControls(camera, canvas);
    controls.enableDamping = !calm;
    controls.dampingFactor = 0.08;
    controls.autoRotateSpeed = 1.6;
    controls.autoRotate = spinning;
    /* The wheel scrolls the page until the visitor has clicked into the preview. */
    controls.enableZoom = coarse;
    controls.addEventListener("start", () => setSpin(false));
    controls.addEventListener("change", () => draw());

    const loader = new lib.GLTFLoader();
    loader.setMeshoptDecoder(lib.MeshoptDecoder);

    three = { lib, renderer, scene, camera, controls, loader, model: null, frame: 0, last: 0, distance: 3 };
    new ResizeObserver(resize).observe(canvas);
    resize();
  }

  function resize() {
    if (!three) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    three.renderer.setSize(width, height, false);
    three.camera.aspect = width / height;
    three.camera.updateProjectionMatrix();
    draw();
  }

  /* Draws only when something moves, so an idle page costs nothing. */
  function draw() {
    if (!three || three.frame || !visible) return;
    three.frame = requestAnimationFrame((now) => {
      const seconds = three.last ? Math.min((now - three.last) / 1000, 0.1) : 1 / 60;
      three.last = now;
      three.frame = 0;
      const moving = three.controls.update(seconds);
      three.renderer.render(three.scene, three.camera);
      if (moving || three.controls.autoRotate) draw();
      else three.last = 0;
    });
  }

  /* ---------- Models ---------- */

  function meshes(root, visit) {
    root.traverse((node) => { if (node.isMesh) visit(node); });
  }

  function dispose(model) {
    meshes(model, (mesh) => {
      mesh.geometry.dispose();
      for (const material of [mesh.userData.original, mesh.userData.clay, mesh.userData.wire].flat()) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value && value.isTexture) {
            value.dispose();
            value.image?.close?.();
          }
        }
        material.dispose();
      }
    });
  }

  function applyMode() {
    if (!three?.model) return;
    const { lib } = three;
    const ink = getComputedStyle(document.body).getPropertyValue("--text-muted").trim() || "#68645a";
    meshes(three.model, (mesh) => {
      const data = mesh.userData;
      if (mode === "clay") {
        data.clay ||= new lib.MeshStandardMaterial({ color: 0xbdb8aa, roughness: 0.72, metalness: 0, side: lib.DoubleSide });
        mesh.material = data.clay;
      } else if (mode === "wire") {
        data.wire ||= new lib.MeshStandardMaterial({ wireframe: true, roughness: 1 });
        data.wire.color = new lib.Color(ink);
        mesh.material = data.wire;
      } else {
        mesh.material = data.original;
      }
    });
    draw();
  }

  /* Centers the model at a radius of 1 and returns its triangle count. */
  function prepare(root, yaw) {
    const { lib } = three;
    let triangles = 0;
    meshes(root, (mesh) => {
      const geometry = mesh.geometry;
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
      mesh.userData.original = mesh.material;
    });
    const holder = new lib.Scene();
    root.rotation.y += (yaw * Math.PI) / 180;
    holder.add(root);
    holder.updateMatrixWorld(true);
    const sphere = new lib.Box3().setFromObject(holder).getBoundingSphere(new lib.Sphere());
    const scale = 1 / (sphere.radius || 1);
    holder.scale.setScalar(scale);
    holder.position.copy(sphere.center).multiplyScalar(-scale);
    /* Half height and turning radius, so flat or tall models both fill the stage. */
    const size = new lib.Box3().setFromObject(holder).getSize(new lib.Vector3());
    holder.userData.extent = { half: size.y / 2, turn: Math.hypot(size.x, size.z) / 2 };
    return { holder, triangles: Math.round(triangles) };
  }

  /* azimuth and polar are in degrees; polar 90 is level with the model. */
  function aim(azimuth, polar) {
    if (!three) return;
    const { camera, controls } = three;
    const a = (azimuth * Math.PI) / 180;
    const p = (polar * Math.PI) / 180;
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    const { half, turn } = three.model?.userData.extent || { half: 1, turn: 1 };
    const height = half * Math.sin(p) + turn * Math.abs(Math.cos(p));
    three.distance = 1.12 * Math.max(height / slope, turn / (slope * camera.aspect)) + turn * 0.6;
    controls.target.set(0, 0, 0);
    camera.position.set(Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)).multiplyScalar(three.distance);
    controls.minDistance = 0.45;
    controls.maxDistance = three.distance * 2.5;
    controls.update();
    draw();
  }

  function orbit(azimuth, polar, zoom) {
    if (!three) return;
    const { camera, controls, lib } = three;
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new lib.Spherical().setFromVector3(offset);
    spherical.theta += azimuth;
    spherical.phi += polar;
    spherical.makeSafe();
    spherical.radius = lib.MathUtils.clamp(spherical.radius * zoom, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    controls.update();
    draw();
  }

  async function show() {
    const item = current;
    const ticket = ++request;
    loadButton.hidden = true;
    progress.hidden = false;
    bar.style.width = "0";
    byId("ip3d-triangles").textContent = "Loading…";
    try {
      started ||= start();
      await started;
      if (ticket !== request) return;
      say("Loading model…");
      const bytes = Number(item.dataset.bytes) || 0;
      const gltf = await three.loader.loadAsync(item.dataset.src, (event) => {
        const total = event.total || bytes;
        if (ticket === request && total) bar.style.width = Math.min(100, (event.loaded / total) * 100) + "%";
      });
      const { holder, triangles } = prepare(gltf.scene, Number(item.dataset.yaw) || 0);
      if (ticket !== request) {
        dispose(holder);
        return;
      }
      if (three.model) {
        three.scene.remove(three.model);
        dispose(three.model);
      }
      three.model = holder;
      three.scene.add(holder);
      applyMode();
      aim(30, 76);
      byId("ip3d-triangles").textContent = triangles.toLocaleString("en-US");
      say("");
      progress.hidden = true;
    } catch (error) {
      if (ticket !== request) return;
      progress.hidden = true;
      byId("ip3d-triangles").textContent = "Not loaded";
      if (three) say("This model didn't load.");
      else started = null;
      if (!status.textContent || status.textContent.startsWith("Loading")) say("The 3D viewer didn't load.");
      loadButton.textContent = "Try again";
      loadButton.hidden = false;
      console.error(error);
    }
  }

  function choose(item) {
    current = item;
    request++;
    items.forEach((other) => other.setAttribute("aria-pressed", String(other === item)));
    byId("ip3d-prompt").textContent = item.dataset.prompt;
    byId("ip3d-made").textContent = item.dataset.made;
    byId("ip3d-full-file").textContent = item.dataset.full;
    /* The old model must not stay on screen under the new one's details. */
    if (three?.model) {
      three.scene.remove(three.model);
      dispose(three.model);
      three.model = null;
      three.renderer.render(three.scene, three.camera);
    }
    const bytes = Number(item.dataset.bytes) || 0;
    if ((coarse || navigator.connection?.saveData) && bytes > ASK_FIRST_BYTES) {
      progress.hidden = true;
      say("");
      byId("ip3d-triangles").textContent = "Not loaded";
      loadButton.textContent = `Load 3D model (${Math.ceil(bytes / 1048576)} MB)`;
      loadButton.hidden = false;
    } else {
      show();
    }
  }

  /* ---------- Controls ---------- */

  /* Picking the model already on show keeps it, so nothing is loaded twice. */
  items.forEach((item) => item.addEventListener("click", () => { if (item !== current) choose(item); }));
  loadButton.addEventListener("click", show);

  document.querySelectorAll("[data-ip3d-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      mode = button.dataset.ip3dMode;
      document.querySelectorAll("[data-ip3d-mode]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      applyMode();
    });
  });

  const VIEWS = { front: [0, 90], side: [90, 90], back: [180, 90], top: [0, 1] };
  document.querySelectorAll("[data-ip3d-view]").forEach((button) => {
    button.addEventListener("click", () => {
      setSpin(false);
      aim(...VIEWS[button.dataset.ip3dView]);
    });
  });

  setSpin(spinning);
  spinButton.addEventListener("click", () => setSpin(!spinning));
  byId("ip3d-zoom-in").addEventListener("click", () => orbit(0, 0, 0.8));
  byId("ip3d-zoom-out").addEventListener("click", () => orbit(0, 0, 1.25));
  byId("ip3d-reset").addEventListener("click", () => aim(30, 76));

  canvas.addEventListener("keydown", (event) => {
    const moves = {
      ArrowLeft: [-0.2, 0, 1], ArrowRight: [0.2, 0, 1], ArrowUp: [0, -0.15, 1], ArrowDown: [0, 0.15, 1],
      "+": [0, 0, 0.85], "=": [0, 0, 0.85], "-": [0, 0, 1.18],
    };
    if (event.key.toLowerCase() === "r" && !event.metaKey && !event.ctrlKey) aim(30, 76);
    else if (moves[event.key] && !event.metaKey && !event.ctrlKey) {
      setSpin(false);
      orbit(...moves[event.key]);
    } else return;
    event.preventDefault();
  });

  canvas.addEventListener("pointerdown", () => { if (three) three.controls.enableZoom = true; });
  canvas.addEventListener("focus", () => { if (three) three.controls.enableZoom = true; });
  canvas.addEventListener("blur", () => { if (three && !coarse) three.controls.enableZoom = false; });

  /* Touch screens: a swipe scrolls the page until the visitor taps into the preview. */
  function setLocked(locked) {
    viewer.classList.toggle("is-locked", locked);
    activate.hidden = !locked;
    release.hidden = locked;
  }
  if (coarse) {
    setLocked(true);
    activate.addEventListener("click", () => setLocked(false));
    release.addEventListener("click", () => setLocked(true));
  }

  /* Full screen, with a fixed overlay where the browser has no element full screen (iPhone). */
  function syncFull() {
    const on = document.fullscreenElement === viewer || viewer.classList.contains("is-expanded");
    fullButton.setAttribute("aria-pressed", String(on));
    fullButton.textContent = on ? "Exit full screen" : "Full screen";
    if (three && on) three.controls.enableZoom = true;
  }
  function expand(on) {
    viewer.classList.toggle("is-expanded", on);
    document.documentElement.classList.toggle("ip3d-expanded-lock", on);
    syncFull();
  }
  fullButton.addEventListener("click", () => {
    if (viewer.classList.contains("is-expanded")) expand(false);
    else if (document.fullscreenElement === viewer) document.exitFullscreen();
    else if (viewer.requestFullscreen) viewer.requestFullscreen().catch(() => expand(true));
    else expand(true);
  });
  document.addEventListener("fullscreenchange", syncFull);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && viewer.classList.contains("is-expanded")) expand(false);
  });

  new MutationObserver(applyMode).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) draw(); });

  let requested = false;
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (!visible) return;
    if (!requested) {
      requested = true;
      choose(current);
    } else {
      draw();
    }
  }, { rootMargin: "200px 0px" }).observe(viewer);
})();
