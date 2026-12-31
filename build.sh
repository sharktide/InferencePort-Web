#!/bin/bash
set -e

cd "$(dirname "$0")"

# Build the Next.js console app (static export)
cd console
npm install
npm run build
cd ..

# Assemble the dist directory
rm -rf dist
mkdir -p dist

if [ -d "api" ]; then
    cp -r "api" dist/
fi
# Copy root static files
for f in index.html sparkboxes.html ipai-3.html ip3d.html platform.html ipx.html pricing.html lightning.html c8a0b912c8e34c1493f1734c916c7ad3.txt verifyemail.html marketplace.html redirect.html tools.html security.html decision.html shield.html install.html reset.html openapp.html authcallback.html robots.txt sitemap.xml llms.txt CNAME LICENSE icon.png; do
  [ -f "$f" ] && cp "$f" dist/
done

# Copy root directories
for d in img styles components schemas scripts .well-known authcallback partnerships; do
  [ -d "$d" ] && cp -r "$d" dist/
done

# Copy Google verification file
cp googlec1c18fb443d3acae.html dist/ 2>/dev/null || true

# Copy Next.js static export into dist/console/
cp -r console/out/* dist/console/ 2>/dev/null || { mkdir -p dist/console && cp -r console/out/* dist/console/; }

# One static page per model, from the public model catalog
node tools/build-model-pages.cjs dist

echo "Build complete. Output in dist/"
