#!/usr/bin/env bash
# Runs one step of the iOS checks. The build-ios job in ci.yml calls each step, so that
# GitHub shows which one failed. Steps share one checkout and run in the order below.
# scripts/ci/local.mjs runs the same steps on a Mac.
# Usage: scripts/ci/ios.sh <step>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

versions=scripts/ci/.tool-versions
require_version() {
  local tool=$1 actual=$2 expected
  expected=$(awk -v tool="$tool" '$1 == tool { print $2 }' "$versions")
  if [ -z "$expected" ]; then
    echo "$versions has no version for $tool. Add a line: $tool <version>" >&2
    exit 1
  elif [ "$actual" != "$expected" ]; then
    echo "$tool is ${actual:-not available}, but $versions needs $expected." >&2
    if [ "$tool" = xcode ]; then
      echo "Select that Xcode with DEVELOPER_DIR. To change the version, update $versions and DEVELOPER_DIR in .github/workflows/ci.yml together." >&2
    else
      echo "Install that version, or change it in $versions." >&2
    fi
    exit 1
  fi
}
require_xcode() { require_version xcode "$(xcodebuild -version 2>/dev/null | awk '/^Build version/ { print $3 }')"; }
require_node() { require_version nodejs "$(node --version 2>/dev/null | tr -d v)"; }
require_bun() { require_version bun "$(bun --version 2>/dev/null)"; }

case "${1:-}" in
  swift-tests)
    require_xcode
    swift test --jobs 2
    ;;
  install)
    require_node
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
    require_xcode
    cd example/ios
    xcodebuild -project NitroWebViewExample.xcodeproj -scheme NitroWebViewExample \
      -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath build/ci CODE_SIGNING_ALLOWED=NO build
    ;;
  # The example copies the package through `file:`, so generate its nitrogen code first.
  # A copy, unlike a link, resolves React and NitroUI from the app, so hooks see one React.
  nitro-ui-package)
    require_bun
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
    require_xcode
    cd example-nitro-ui
    bun run nitro-ui ios --build-only
    ;;
  *)
    echo "Unknown step '${1:-}'. The steps are listed in $0." >&2
    exit 2
    ;;
esac
