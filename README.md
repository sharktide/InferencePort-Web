# InferencePort-Web

This folder contains the official website for InferencePort AI (InferencePort-Web).

Learn more at the official website: https://inferenceport.ai

Decision-model API examples and setup are documented in [decision.html](decision.html).
The console Decisions playground and marketplace filter read the backend catalog.

## Model pages

`build.sh` and `build.ps1` run `tools/build-model-pages.cjs`, which reads the public
catalog at `https://api.inferenceport.ai/v1/models` and writes one page per model to
`dist/models/`, plus `dist/sitemap-models.xml`, and adds a link to each page to
`dist/marketplace.html`, which is the list of models. The page layout is in
`tools/model-pages/render.cjs`. Only the fields named in those two files
are published. The build fails if the catalog cannot be read or looks too short, so
the previous deployment stays live.

To preview without the whole site build:

```sh
node tools/build-model-pages.cjs dist
```

Set `SKIP_MODEL_PAGES=1` to build the site without them, or `MODELS_CATALOG_FILE`
to use a saved catalog response. `.github/workflows/refresh-model-pages.yml`
redeploys daily once the `VERCEL_DEPLOY_HOOK_URL` repository secret is set.
