const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const script = fs.readFileSync(require("node:path").join(__dirname, "../scripts/material-storm.js"), "utf8");

function harness({wide = true, motion = true, left = 260} = {}) {
  const frames = new Map();
  let id = 0, strokes = 0, rectangles = [], clears = 0, points = [], paths = [];
  const handlers = {}, observer = {}, mediaEvents = {};
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === "beginPath") return () => {points = [];};
      if (key === "moveTo" || key === "lineTo") return (...point) => points.push(point);
      if (key === "stroke") return () => {strokes++;paths.push(points.slice());};
      if (key === "clearRect") return () => clears++;
      if (key === "rect") return (...args) => rectangles.push(args);
      return target[key] || (() => {});
    }
  });
  const canvas = {getContext: () => ctx, getBoundingClientRect: () => ({width:820,height:740,top:0,left:0})};
  const control = {hidden:true, style:{}, firstElementChild:{}, addEventListener:(e,cb) => handlers[e]=cb,
    setAttribute:(name,value) => control[name]=value};
  const elements = {
    ".material-storm":canvas, ".material-storm-control":control,
    ".lp-hero-copy":{getBoundingClientRect:() => ({left,top:100,bottom:435})},
    ".lp-hero-grid":{getBoundingClientRect:() => ({bottom:550})}
  };
  const hero = {querySelector:s => elements[s]};
  function media(query,matches) {
    return {matches,addEventListener:(event,handler) => mediaEvents[query]=handler};
  }
  const desktop = media("desktop",wide), reduced = media("reduced",!motion);
  const document = {querySelector:()=>hero,documentElement:{},hidden:false,
    addEventListener:(event,handler)=>handlers[event]=handler};
  class IntersectionObserver {
    constructor(handler) {observer.intersection=handler;}
    observe() {}
  }
  class ResizeObserver { constructor(handler) {observer.resize=handler;} observe() {} }
  class MutationObserver { constructor(handler) {observer.theme=handler;} observe() {} }
  const window = {devicePixelRatio:2,matchMedia:q=>q.includes("min-width")?desktop:reduced,
    addEventListener:(event,handler)=>handlers[event]=handler, IntersectionObserver, ResizeObserver, MutationObserver};
  vm.runInNewContext(script,{document,window,IntersectionObserver,ResizeObserver,MutationObserver,
    getComputedStyle:()=>({getPropertyValue:()=>"#aa8800"}),
    requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},
    cancelAnimationFrame:key=>frames.delete(key)});
  return {frames,control,canvas,document,handlers,observer,desktop,reduced,mediaEvents,
    strokes:()=>strokes,clears:()=>clears,rectangles:()=>rectangles,paths:()=>paths,
    tick(time) {const [key,fn]=frames.entries().next().value;frames.delete(key);fn(time);}};
}

test("electrical field draws immediately, clips to gutter and avoids copy/metrics", () => {
  const h = harness();
  assert.ok(h.strokes() >= 15);
  assert.deepEqual(h.rectangles(), [[0,0,236,550]]);
  assert.equal(h.canvas.width,1435);  // DPR is capped at 1.75
  assert.equal(h.frames.size,1);
  assert.equal(h.control.hidden,false);
  const strokes = h.strokes();
  h.tick(40); h.tick(80);
  assert.ok(h.strokes() > strokes);
  assert.equal(h.frames.size,1);
});

test("the four conductive paths are strictly mirrored regular hexagonal cells", () => {
  const h = harness();
  const routes = h.paths().filter(path => path.length === 9);
  assert.equal(routes.length, 4);
  const [a,b,c,d] = routes;
  const [cx,cy] = a[0];
  assert.equal(cx, 118);
  assert.equal(cy, 275);
  const roundPath = p => p.map(([x,y]) => [Math.round(x*1e6),Math.round(y*1e6)]);
  const reflect = (path, x, y) => path.map(([px,py]) => [cx+x*(px-cx),cy+y*(py-cy)]);
  assert.deepEqual(roundPath(b), roundPath(reflect(a,-1,1)));
  assert.deepEqual(roundPath(c), roundPath(reflect(a,1,-1)));
  assert.deepEqual(roundPath(d), roundPath(reflect(a,-1,-1)));
  for (const route of routes) {
    const length = (p,q) => Math.hypot(q[0]-p[0],q[1]-p[1]);
    for (const offset of [1,5]) {
      const lengths = [0,1,2].map(i=>length(route[offset+i],route[offset+i+1]));
      assert.ok(lengths.every(x => Math.abs(x-lengths[0])<1e-8));
    }
    assert.ok(route.every(([x,y]) => x > 0 && x < 236 && y > 0 && y < 550));
  }
  assert.equal(h.control.style.left, "104px");
  const narrow = harness({left:52});
  assert.equal(narrow.strokes(),0);
  assert.equal(narrow.control.hidden,true);
});

test("small screens, reduced motion and user pause do not schedule animation", () => {
  const small = harness({wide:false});
  assert.equal(small.frames.size,0);
  assert.equal(small.strokes(),0);
  assert.equal(small.control.hidden,true);
  const reduced = harness({motion:false});
  assert.equal(reduced.frames.size,0);
  assert.ok(reduced.strokes()>0);
  assert.equal(reduced.control.hidden,true);
  const wide = harness();
  wide.handlers.click();
  assert.equal(wide.frames.size,0);
  assert.equal(wide.control["aria-label"],"Resume electrical field animation");
  wide.handlers.click();
  assert.equal(wide.frames.size,1);
  wide.reduced.matches=true;
  wide.mediaEvents.reduced();
  assert.equal(wide.frames.size,0);
  assert.equal(wide.control.hidden,true);
});

test("offscreen and hidden tabs stop rendering and resume without duplicate loops", () => {
  const h = harness();
  h.observer.intersection([{isIntersecting:false}]);
  assert.equal(h.frames.size,0);
  h.observer.intersection([{isIntersecting:true}]);
  assert.equal(h.frames.size,1);
  h.document.hidden=true;
  h.handlers.visibilitychange();
  assert.equal(h.frames.size,0);
  h.document.hidden=false;
  h.handlers.visibilitychange();
  assert.equal(h.frames.size,1);
  const prior = h.clears();
  h.observer.theme();
  assert.ok(h.clears()>prior);
  assert.equal(h.frames.size,1);
});
