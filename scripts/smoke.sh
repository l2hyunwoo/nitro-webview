#!/usr/bin/env bash
# Usage: scripts/smoke.sh <rn|nitro-ui> <ios|android>
#
# rn: builds the example app with ENTRY_FILE=index.smoke.js, so the bundle registers
# example/src/smoke.tsx instead of the demo app. No Metro is needed, and normal builds
# (index.js) are unchanged.
# nitro-ui: builds example-nitro-ui in Release with the NitroUI CLI (Bun).
# Pages are inline HTML or come from scripts/smoke-server.mjs, so no check depends on the network.
# The app logs one "SMOKE <host> ..." line for the initial load, one per NitroWebViewMethods
# member, one per event prop, and one per "effect:" check in scripts/smoke-events.ts, then
# "SMOKE DONE pass=<n> fail=<m>". Exit 0 only when fail=0 and every item reported ok.
#
# Prerequisites: yarn install and yarn nitrogen (rn), bun install (nitro-ui).
# iOS rn runs `react-native spm` first (SwiftPM integration, Nitro v1).
# Targets: SMOKE_IOS_UDID (default: first available iPhone simulator);
#          ANDROID_SERIAL (default: first emulator-* in adb devices).
# Logs: SMOKE_LOG_DIR (default: build/smoke).
set -euo pipefail

[[ "${1:-}" =~ ^(rn|nitro-ui)$ && "${2:-}" =~ ^(ios|android)$ ]] || {
  echo "usage: $0 <rn|nitro-ui> <ios|android>" >&2
  exit 2
}
host=$1
platform=$2
root=$(cd "$(dirname "$0")/.." && pwd)
example=$root/example
logs=${SMOKE_LOG_DIR:-$root/build/smoke}
timeout_s=300
mkdir -p "$logs"
build_log=$logs/$host-$platform-build.log
app_log=$logs/$host-$platform.log
: >"$app_log"

expected=$( (echo load; node "$root/scripts/compare-public-api.mjs" | node -e '
const api = JSON.parse(require("fs").readFileSync(0, "utf8"))["."];
console.log(Object.keys(api.NitroWebViewMethods.interface.members).join("\n"));
console.log(Object.keys(api.NitroWebViewProps.interface.properties).filter((p) => /^on[A-Z]/.test(p)).join("\n"))'
  grep -oE "'effect:[A-Za-z]+'" "$root/scripts/smoke-events.ts" | tr -d "'"))
expected_count=$(wc -l <<<"$expected" | tr -d ' ')
echo "expected items: $expected_count"

# One port per platform, so iOS and Android can run at the same time.
server_port=$([[ $platform == ios ]] && echo 8116 || echo 8117)
node "$root/scripts/smoke-server.mjs" "$server_port" &
pids=$!
trap 'kill $pids 2>/dev/null || true' EXIT

# Polls until SMOKE DONE, the timeout, or the app process disappears.
# alive() refreshes $app_log and succeeds while the app process runs.
wait_for_done() {
  local started=$SECONDS running
  while ((SECONDS - started < timeout_s)); do
    if alive; then running=1; else running=0; fi
    grep -q 'SMOKE DONE' "$app_log" && return 0
    if ((running == 0 && SECONDS - started > 15)); then
      echo "app process exited before SMOKE DONE (crash?)" >&2
      return 1
    fi
    sleep 2
  done
  echo "no SMOKE DONE within ${timeout_s}s" >&2
  return 1
}

if [[ $platform == ios ]]; then
  udid=${SMOKE_IOS_UDID:-$(xcrun simctl list devices available -j | node -e '
const { devices } = JSON.parse(require("fs").readFileSync(0, "utf8"));
const d = Object.values(devices).flat().find((d) => d.name.startsWith("iPhone"));
if (d) console.log(d.udid);')}
  [[ -n $udid ]] || { echo "no iPhone simulator available" >&2; exit 1; }
  echo "simulator: $udid"
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null

  if [[ $host == nitro-ui ]]; then
    echo "building (log: $build_log)"
    if ! (cd "$root/example-nitro-ui" && bun run nitro-ui prepare && bun run ios --device "$udid" --release) \
      >"$build_log" 2>&1; then
      tail -20 "$build_log" >&2
      exit 1
    fi
    # The CLI installs and launches; relaunch below with the log stream attached.
    bundle_id=io.github.l2hyunwoo.nitrowebviewexample
    log_subsystem=$bundle_id
  else
  # SwiftPM integration: `react-native spm` regenerates the autolinked packages (ignored by git).
  echo "react-native spm"
  (cd "$example" && yarn react-native spm --yes) >"$build_log.spm" 2>&1 || { tail -20 "$build_log.spm" >&2; exit 1; }
  echo "building (log: $build_log)"
  dd=$root/build/smoke/ios-derived-data
  if ! xcodebuild -project "$example/ios/NitroWebViewExample.xcodeproj" \
    -scheme NitroWebViewExample -configuration Release -sdk iphonesimulator \
    -destination "id=$udid" -derivedDataPath "$dd" \
    ENTRY_FILE=index.smoke.js build >"$build_log" 2>&1; then
    tail -20 "$build_log" >&2
    exit 1
  fi
  app=$dd/Build/Products/Release-iphonesimulator/NitroWebViewExample.app
  bundle_id=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
  xcrun simctl terminate "$udid" "$bundle_id" 2>/dev/null || true
  xcrun simctl install "$udid" "$app"
  log_subsystem=com.facebook.react.log
  fi

  xcrun simctl terminate "$udid" "$bundle_id" 2>/dev/null || true
  xcrun simctl spawn "$udid" log stream --level info --style compact \
    --predicate "subsystem == \"$log_subsystem\" AND eventMessage CONTAINS \"SMOKE \"" \
    >"$logs/$host-ios-raw.log" 2>&1 &
  pids="$pids $!"
  sleep 2
  xcrun simctl launch "$udid" "$bundle_id" >/dev/null
  killed=0
  alive() {
    grep -oE "SMOKE ($host|DONE) .*" "$logs/$host-ios-raw.log" >"$app_log" || true
    # onRenderProcessGone: end the web content processes of this simulator only.
    if ((killed == 0)) && grep -q 'host kill-web-content' "$app_log"; then
      killed=1
      sim_pid=$(pgrep -f "launchd_sim .*/$udid/") && pkill -9 -P "$sim_pid" -f WebKit.WebContent || true
    fi
    xcrun simctl spawn "$udid" launchctl list | grep "UIKitApplication:$bundle_id" >/dev/null
  }
else
  export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
  adb=$ANDROID_HOME/platform-tools/adb
  serial=${ANDROID_SERIAL:-$("$adb" devices | awk '/^emulator-[0-9]+\tdevice$/ { print $1; exit }')}
  [[ -n $serial ]] || { echo "no Android emulator found; set ANDROID_SERIAL" >&2; exit 1; }
  echo "device: $serial"
  "$adb" -s "$serial" wait-for-device
  abi=$("$adb" -s "$serial" shell getprop ro.product.cpu.abi | tr -d '\r')

  if [[ $host == nitro-ui ]]; then
    # Gradle does not track the JavaScript outside example-nitro-ui/, so always bundle again.
    rm -rf "$root/example-nitro-ui/.nitro/android/runtime-build/generated/nitroUI/assets"
    echo "building (log: $build_log)"
    # The CLI's own launch step uses a `cmd package` option that API 26 does not have.
    if ! (cd "$root/example-nitro-ui" && bun run nitro-ui prepare &&
      bun run nitro-ui android --build-only --release --abi "$abi") >"$build_log" 2>&1; then
      tail -20 "$build_log" >&2
      exit 1
    fi
    package=io.github.l2hyunwoo.nitrowebviewexample
    "$adb" -s "$serial" install -r "$root/example-nitro-ui/android/app/build/outputs/apk/release/app-release.apk" >/dev/null
    log_tag=NitroUI
  else

  # The Release variant fails dex merging (duplicate com.facebook.fbreact.specs classes from the
  # library's codegen), so build Debug and make the RN plugin bundle ENTRY_FILE into it.
  # With no Metro on 8081, the debug app falls back to the bundled JS.
  init_script=$root/build/smoke/bundle-debug.init.gradle
  mkdir -p "$(dirname "$init_script")"
  cat >"$init_script" <<'GRADLE'
allprojects {
  plugins.withId("com.facebook.react") {
    if (project.plugins.hasPlugin("com.android.application")) {
      project.extensions.getByName("react").debuggableVariants.set([])
    }
  }
}
GRADLE
  # Gradle does not track the JavaScript outside example/, so always bundle again.
  rm -rf "$example/android/app/build/generated/assets/react"
  echo "building $abi (log: $build_log)"
  if ! (cd "$example/android" && ENTRY_FILE=index.smoke.js ./gradlew :app:assembleDebug \
    -I "$init_script" -PreactNativeArchitectures="$abi" --console=plain) >"$build_log" 2>&1; then
    tail -20 "$build_log" >&2
    exit 1
  fi
  package=nitrowebview.example
  "$adb" -s "$serial" install -r "$example/android/app/build/outputs/apk/debug/app-debug.apk" >/dev/null
  log_tag=ReactNativeJS
  fi
  "$adb" -s "$serial" shell am force-stop "$package"
  # API 26 clears the log but exits with an error.
  "$adb" -s "$serial" logcat -c || true
  "$adb" -s "$serial" reverse tcp:8116 "tcp:$server_port" >/dev/null
  "$adb" -s "$serial" shell am start -n "$package/.MainActivity" >/dev/null
  tapped=0
  alive() {
    "$adb" -s "$serial" logcat -d -s "$log_tag:I" | grep -oE "SMOKE ($host|DONE) .*" >"$app_log" || true
    # New windows: touch the middle of the screen, which the page covers with a link.
    if (($(grep -c 'host tap' "$app_log") > tapped)); then
      tapped=$((tapped + 1))
      "$adb" -s "$serial" shell input tap $("$adb" -s "$serial" shell wm size | tail -1 | awk -F'[ x]' '{ print $(NF-1) / 2, $NF / 2 }' | tr -d '\r')
    fi
    # API 26 sometimes prints no pid for a running app, so ask up to three times.
    for _ in 1 2 3; do
      "$adb" -s "$serial" shell pidof "$package" >/dev/null && return 0
      sleep 1
    done
    return 1
  }
fi

wait_for_done || { cat "$app_log"; exit 1; }
alive || true
cat "$app_log"

done_line=$(grep -m1 'SMOKE DONE' "$app_log")
pass=$(sed -E 's/.*pass=([0-9]+).*/\1/' <<<"$done_line")
fail=$(sed -E 's/.*fail=([0-9]+).*/\1/' <<<"$done_line")
missing=$(while read -r member; do
  grep -qE "^SMOKE $host $member (sync|async) ok " "$app_log" || echo "$member"
done <<<"$expected")

echo "result: pass=$pass fail=$fail expected=$expected_count log=$app_log"
if [[ $fail != 0 || $pass != "$expected_count" || -n $missing ]]; then
  [[ -n $missing ]] && echo "items without an ok line: $(tr '\n' ' ' <<<"$missing")" >&2
  exit 1
fi
