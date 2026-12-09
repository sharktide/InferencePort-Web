$ErrorActionPreference = "Stop"

# Set location to the script's directory
Set-Location $PSScriptRoot

# Build the Next.js console app (static export)
Push-Location console
npm install
npm run build
Pop-Location

# Assemble the dist directory
if (Test-Path dist) {
    Remove-Item -Recurse -Force dist
}
New-Item -ItemType Directory -Force -Path dist | Out-Null

if (Test-Path "api" -PathType Container) {
    Copy-Item -Recurse "api" dist/
}
# Copy root static files
$files = @(
    "index.html", "ipai-3.html", "platform.html", "ipx.html", "pricing.html", "lightning.html", "marketplace.html", 
    "redirect.html", "tools.html", 
    "security.html", "decision.html", "shield.html", "install.html", "reset.html", "verifyemail.html",
    "openapp.html", "authcallback.html", "robots.txt", "sitemap.xml", "llms.txt",
    "CNAME", "LICENSE", "icon.png", "c8a0b912c8e34c1493f1734c916c7ad3.txt"
)

foreach ($f in $files) {
    if (Test-Path $f -PathType Leaf) {
        Copy-Item $f dist/
    }
}

# Copy root directories
$dirs = @("img", "styles", "components", "schemas", "scripts", ".well-known", "authcallback", "partnerships")

foreach ($d in $dirs) {
    if (Test-Path $d -PathType Container) {
        Copy-Item -Recurse $d dist/
    }
}

# Publish the product screenshot used by the IPAI-3 page.
New-Item -ItemType Directory -Force -Path "dist/screenshots/console" | Out-Null
Copy-Item "screenshots/console/playground-text-1440.png" "dist/screenshots/console/"

# Copy Google verification file (ignore errors if not found)
if (Test-Path "googlec1c18fb443d3acae.html") {
    Copy-Item "googlec1c18fb443d3acae.html" dist/
}

# Copy Next.js static export into dist/console/
if (-not (Test-Path "dist/console")) {
    New-Item -ItemType Directory -Force -Path "dist/console" | Out-Null
}
Copy-Item -Recurse -Force "console/out/*" "dist/console/"

Write-Output "Build complete. Output in dist/"
