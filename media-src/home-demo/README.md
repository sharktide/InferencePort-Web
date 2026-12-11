# Homepage demo clip

Source for the 31-second clip in the homepage `#demo` section. It is not deployed
(`build.sh` copies only `img/`, `styles/`, `scripts/`, etc.); only the rendered files in
`img/demo/` ship.

- `scene.html` — the whole animation as a pure function `render(t)`; open it in a browser
  and call `render(9.6)` in the console to inspect any moment.
- `render.cjs` — captures 30 fps frames with Playwright and encodes `home-demo.mp4`,
  `home-demo.webm` and `home-demo-poster.jpg` into `img/demo/`.

```bash
npm install --no-save playwright   # plus ffmpeg on PATH
node media-src/home-demo/render.cjs
```

Copy rules: the comparison is deliberately generic ("typical multi-vendor stack") and
labelled illustrative. It reuses the capability wording of the homepage comparison table
and makes no benchmark, price or speed claims. If product claims on the page change,
update `scene.html` and `#demo`'s text transcript together, then re-render.
