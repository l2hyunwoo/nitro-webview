#!/usr/bin/env bash
# Runs one step of the iOS checks. The build-ios job in ci.yml calls each step, so that
# GitHub shows which one failed. Steps share one checkout and run in the order below.
# Usage: scripts/ci/ios.sh <step>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

case "${1:-}" in
  swift-tests)
    swift test --jobs 2
    ;;
  install)
    yarn install --immutable
    ;;
  nitrogen)
    yarn nitrogen
    ;;
  # Nitro Modules 1.0 builds iOS through Swift Package Manager (react-native spm), not CocoaPods.
  swift-packages)
    cd example
    yarn react-native spm --yes
    ;;
  example-build)
    cd example/ios
    xcodebuild -project NitroWebViewExample.xcodeproj -scheme NitroWebViewExample \
      -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath build/ci CODE_SIGNING_ALLOWED=NO build
    ;;
  # The example copies the package through `file:`, so generate its nitrogen code first.
  # A copy, unlike a link, resolves React and NitroUI from the app, so hooks see one React.
  nitro-ui-package)
    cd packages/nitro-ui
    bun install --frozen-lockfile
    bun run specs
    ;;
  nitro-ui-example)
    cd example-nitro-ui
    bun install --frozen-lockfile
    bun run typecheck
    ;;
  nitro-ui-build)
    cd example-nitro-ui
    bun run nitro-ui ios --build-only
    ;;
  *)
    echo "Unknown step '${1:-}'. The steps are listed in $0." >&2
    exit 2
    ;;
esac
