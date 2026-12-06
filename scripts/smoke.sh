#!/usr/bin/env bash
# Smoke-tests the NitroWebView component and every ref method on a simulator/emulator.
#
# Usage: bash scripts/smoke.sh rn <ios|android>
#
# Builds the example Debug app and serves the smoke runner (example/src/smoke)
# from Metro started with NITRO_SMOKE=1. Then launches the app, reads `SMOKE ...`
# lines from the device log and exits 0 only when fail=0 and pass equals the
# expected item count (one `load` item plus one item per NitroWebViewMethods member).
# The page is inline HTML, so the result does not depend on the network.
#
# Environment:
#   SMOKE_METRO_PORT   Metro port (default 8090)
#   SMOKE_IOS_UDID     simulator UDID (default: first booted iPhone simulator)
#   SMOKE_ANDROID_AVD  AVD to use (default nitro_release_verify); booted if not running
#   SMOKE_LOG_DIR      where logs go (default $TMPDIR/nitro-webview-smoke)
set -euo pipefail

[[ "${1:-}" == rn && "${2:-}" =~ ^(ios|android)$ ]] || {
  echo "Usage: bash scripts/smoke.sh rn <ios|android>" >&2
  exit 2
}
host=$1
platform=$2
root=$(cd "$(dirname "$0")/.." && pwd)
app=$root/example
ios_bundle_id=org.reactjs.native.example.example
android_id=com.example
port=${SMOKE_METRO_PORT:-8090}
log_dir=${SMOKE_LOG_DIR:-${TMPDIR:-/tmp}/nitro-webview-smoke}
mkdir -p "$log_dir"
raw_log=$log_dir/device-$host-$platform.log
result_log=$log_dir/smoke-$host-$platform.log
pids=()
restore_js_location=
cleanup() {
  for p in ${pids[@]+"${pids[@]}"}; do kill "$p" 2>/dev/null || true; done
  if [[ -n $restore_js_location ]]; then $restore_js_location >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT
die() { echo "smoke: $*" >&2; exit 1; }

expected=$(node "$root/scripts/compare-public-api.mjs" | node -e '
  const api = JSON.parse(require("fs").readFileSync(0, "utf8"))["."];
  console.log(Object.keys(api.NitroWebViewMethods.interface.members).length + 1);')
echo "smoke: expecting $expected items"

if curl -sf "http://localhost:$port/status" >/dev/null; then
  die "port $port is already in use; stop that server or set SMOKE_METRO_PORT"
fi
(cd "$app" && NITRO_SMOKE=1 exec npx react-native start --port "$port" --reset-cache) \
  >"$log_dir/metro-$platform.log" 2>&1 &
pids+=($!)

if [[ $platform == ios ]]; then
  bundle_id=$ios_bundle_id
  udid=${SMOKE_IOS_UDID:-$(xcrun simctl list devices booted -j | node -e '
    const d = Object.values(JSON.parse(require("fs").readFileSync(0, "utf8")).devices).flat();
    console.log(d.find((x) => x.name.startsWith("iPhone"))?.udid ?? "")')}
  [[ -n $udid ]] || die "no booted iPhone simulator; boot one or set SMOKE_IOS_UDID"
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null
  if ! cmp -s "$app/ios/Podfile.lock" "$app/ios/Pods/Manifest.lock"; then
    echo "smoke: pod install (log: $log_dir/pods.log)"
    (cd "$app/ios" && pod install) >"$log_dir/pods.log" 2>&1 || die "pod install failed"
  fi
  echo "smoke: building iOS (log: $log_dir/build-ios.log)"
  xcodebuild -workspace "$app/ios/example.xcworkspace" \
    -scheme example -configuration Debug -sdk iphonesimulator \
    -destination "id=$udid" -derivedDataPath "$app/ios/build" \
    RCT_METRO_PORT="$port" build >"$log_dir/build-ios.log" 2>&1 ||
    die "iOS build failed"
  xcrun simctl install "$udid" "$app/ios/build/Build/Products/Debug-iphonesimulator/example.app"
  xcrun simctl terminate "$udid" "$bundle_id" 2>/dev/null || true
  # The prebuilt React core ignores RCT_METRO_PORT; this user default selects the server.
  # Restore the previous value on exit so normal debug launches use their usual server.
  if prev_js_location=$(xcrun simctl spawn "$udid" defaults read "$bundle_id" RCT_jsLocation 2>/dev/null); then
    restore_js_location="xcrun simctl spawn $udid defaults write $bundle_id RCT_jsLocation $prev_js_location"
  else
    restore_js_location="xcrun simctl spawn $udid defaults delete $bundle_id RCT_jsLocation"
  fi
  xcrun simctl spawn "$udid" defaults write "$bundle_id" RCT_jsLocation "localhost:$port"
  xcrun simctl spawn "$udid" log stream --style compact --level info \
    --predicate 'subsystem == "com.facebook.react.log"' >"$raw_log" 2>&1 &
  pids+=($!)
  launch() { xcrun simctl launch --terminate-running-process "$udid" "$bundle_id" >/dev/null; }
  alive() { xcrun simctl spawn "$udid" launchctl list | grep "$bundle_id" >/dev/null; }
else
  bundle_id=$android_id
  avd=${SMOKE_ANDROID_AVD:-nitro_release_verify}
  find_serial() {
    for s in $(adb devices | awk '/^emulator-[0-9]+\tdevice$/ {print $1}'); do
      [[ $(adb -s "$s" emu avd name 2>/dev/null | head -1 | tr -d '\r') == "$avd" ]] && echo "$s" && return
    done
    return 0
  }
  serial=$(find_serial)
  if [[ -z $serial ]]; then
    "${ANDROID_HOME:-$HOME/Library/Android/sdk}/emulator/emulator" -avd "$avd" -no-snapshot-save \
      >"$log_dir/emulator.log" 2>&1 &
    for _ in $(seq 120); do serial=$(find_serial); [[ -n $serial ]] && break; sleep 2; done
    [[ -n $serial ]] || die "emulator $avd did not start"
  fi
  for _ in $(seq 150); do
    [[ $(adb -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]] && break
    sleep 2
  done
  [[ $(adb -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]] ||
    die "emulator $serial did not finish booting within 300s"
  abi=$(adb -s "$serial" shell getprop ro.product.cpu.abi | tr -d '\r')
  echo "smoke: building Android for $serial/$abi (log: $log_dir/build-android.log)"
  # assemble + `adb -s` install so no other connected device is touched.
  (cd "$app/android" && ./gradlew app:assembleDebug --console=plain \
    -PreactNativeArchitectures="$abi" -PreactNativeDevServerPort="$port") \
    >"$log_dir/build-android.log" 2>&1 || die "Android build failed"
  adb -s "$serial" install -r "$app/android/app/build/outputs/apk/debug/app-debug.apk" >/dev/null
  adb -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null
  adb -s "$serial" shell am force-stop "$bundle_id"
  # A debug_http_host saved from the dev menu overrides the built-in port; point it at this
  # Metro and restore the previous preferences on exit.
  prefs=shared_prefs/${bundle_id}_preferences.xml
  run_as() { adb -s "$serial" shell "run-as $bundle_id sh -c '$1'"; }
  if run_as "cat $prefs" >"$log_dir/prefs-backup.xml" 2>/dev/null; then
    restore_prefs() { run_as "cat > $prefs" <"$log_dir/prefs-backup.xml"; }
  else
    restore_prefs() { run_as "rm -f $prefs"; }
  fi
  restore_js_location=restore_android_prefs
  restore_android_prefs() { adb -s "$serial" shell am force-stop "$bundle_id"; restore_prefs; }
  printf '<?xml version="1.0" encoding="utf-8"?><map><string name="debug_http_host">localhost:%s</string></map>\n' "$port" |
    run_as "mkdir -p shared_prefs && cat > $prefs"
  adb -s "$serial" logcat -c
  adb -s "$serial" logcat -v raw -s "ReactNativeJS:I" >"$raw_log" 2>&1 &
  pids+=($!)
  launch() { adb -s "$serial" shell am start -n "$bundle_id/.MainActivity" >/dev/null; }
  alive() { [[ -n $(adb -s "$serial" shell pidof "$bundle_id" | tr -d '\r') ]]; }
fi

for _ in $(seq 60); do curl -sf "http://localhost:$port/status" >/dev/null && break; sleep 1; done
curl -sf "http://localhost:$port/status" >/dev/null || die "Metro did not start (see $log_dir/metro-$platform.log)"

launch
echo "smoke: launched; waiting up to 180s for SMOKE DONE"
done_line=
for i in $(seq 180); do
  done_line=$(grep -o 'SMOKE DONE pass=[0-9]* fail=[0-9]*' "$raw_log" || true)
  [[ -n $done_line ]] && break
  # Give the process a few seconds to appear before treating its absence as a crash.
  if (( i > 15 )) && ! alive; then die "app is not running (crash?); see $raw_log"; fi
  sleep 1
done
[[ -n $done_line ]] || die "no SMOKE DONE within 180s; see $raw_log"

# Reassemble chunked results (SMOKE+ lines) into one line per item. The iOS
# compact log style prints a backslash as \134.
grep -o "SMOKE[+]\{0,1\} $host .*" "$raw_log" | sed -E -e 's/[[:space:]]+$//' -e 's/\\134/\\/g' | awk -v host="$host" '
  $1 == "SMOKE" && $2 == host { if (line) print line; line = $0; next }
  { sub("^SMOKE[+] " host " [^ ]+ ", ""); line = line $0 }
  END { if (line) print line }' >"$result_log"
echo "$done_line" >>"$result_log"

grep ' fail ' "$result_log" || true
pass=$(sed -E 's/.*pass=([0-9]+).*/\1/' <<<"$done_line")
fail=$(sed -E 's/.*fail=([0-9]+).*/\1/' <<<"$done_line")
echo "smoke: $done_line expected=$expected (results: $result_log)"
[[ $fail == 0 && $pass == "$expected" ]] || die "FAILED"
echo "smoke: PASSED"
