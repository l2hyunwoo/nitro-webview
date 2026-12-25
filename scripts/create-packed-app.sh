#!/usr/bin/env bash
# Creates an app from the React Native template and installs the packed library in it.
#
# Usage: bash scripts/create-packed-app.sh <new-directory>
#
# Set the versions with PACKAGE_HOST_VERSION (React Native) and PACKAGE_REACT_VERSION.
# Run `yarn prepare` first. The app is a real consumer: it gets a copy of the tarball
# contents, not a link to this repository.
set -euo pipefail

app=${1:?usage: create-packed-app.sh <new-directory>}
root=$(cd "$(dirname "$0")/.." && pwd)
[[ ! -e $app ]] || { echo "$app already exists" >&2; exit 1; }
mkdir -p "$(dirname "$app")"
app=$(cd "$(dirname "$app")" && pwd)/$(basename "$app")
tarballs=$(mktemp -d)
trap 'rm -rf "$tarballs"' EXIT

# npm 10 runs `prepare` even with --ignore-scripts, so do not read the file name from its output.
(cd "$root/packages/react-native" && npm pack --ignore-scripts --pack-destination "$tarballs")
tarball=$(echo "$tarballs"/*.tgz)
# Run the CLI outside the repository so that it does not pick up this project's settings.
(cd "$tarballs" && npx --yes @react-native-community/cli@21.1.2 init PackedApp \
  --version "$PACKAGE_HOST_VERSION" --directory "$app" --pm npm --skip-install --skip-git-init)

nitro=$(node -p "require('$root/packages/react-native/package.json').peerDependencies['nitro-core']")
cd "$app"
npm install --no-audit --no-fund --save-exact "$tarball" \
  "react@$PACKAGE_REACT_VERSION" "react-native-nitro-modules@$nitro" "nitro-core@$nitro"
[[ ! -L node_modules/@nitro-webview/react-native ]] || { echo "@nitro-webview/react-native is a link, not a copy" >&2; exit 1; }

# The installation guide asks every Android app to add this repository.
cat >>android/build.gradle <<'GRADLE'

allprojects {
    repositories {
        maven { url "https://maven.mozilla.org/maven2" }
    }
}
GRADLE

node -p '["react-native", "react", "react-native-nitro-modules", "nitro-core", "@nitro-webview/react-native"].map((name) =>
  `${name}@${JSON.parse(require("fs").readFileSync(`node_modules/${name}/package.json`)).version}`).join(" ")'
