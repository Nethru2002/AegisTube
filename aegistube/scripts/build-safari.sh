set -euo pipefail

npm run build:targets
xcrun safari-web-extension-converter build-artifacts/safari-web-extension \
  --project-location release/safari-xcode \
  --app-name AegisTube \
  --bundle-identifier dev.aegistube.safari \
  --macos-only \
  --no-open