# Example app

This playground exercises Nitro WebView on Android and iOS. For library usage, see the [official documentation](https://l2hyunwoo.github.io/nitro-webview/).
Complete the [React Native environment setup](https://reactnative.dev/docs/set-up-your-environment) before building the app.
Use Node.js 22.13 or later in the Node 22 line for development checks.

## Run the playground

From the repository root:

```sh
yarn install && yarn prepare
(cd example && yarn install)
(cd example/ios && bundle install && bundle exec pod install)
(cd example && yarn start)
```

In another terminal, run `(cd example && yarn android)` or `(cd example && yarn ios)`.
The example links to the library in this repository. Rebuild the app after changing native code or generated bindings.

## Manual verification screens

For POST echo checks, run `node example/scripts/post-verification-server.mjs` from the repository root.
On Android, also run `adb reverse tcp:18965 tcp:18965`. Open `PostVerificationScreen` in the playground.
The page displays the HTTP response; the server logs the method, body, and content type.

`PermissionsVerificationScreen` checks real camera, microphone, and location access.
Use a device with the required hardware. Android deny mode checks origin blocking after OS permissions are granted.
Missing hardware, location timeouts, and unavailable services are failures, not simulated successes.
For playback fixture details, see [media fixture](src/fixtures/README.md).

## Package and release checks

`yarn prepare` and `yarn prepack` compile TypeScript. They do not run Nitrogen.
Run `yarn check:codegen` to generate bindings and reject changes under `nitrogen/generated`.
Run `yarn test:package` to build declarations, inspect an actual npm tarball, and compile package-root imports in an isolated consumer.
The package check installs the tarball with lifecycle scripts disabled. It does not perform native builds.
CI runs the package check on both ends of the peer ranges and on the versions between them that `package-smoke` in `ci.yml` lists.
For the lower bound, CI also creates a new app with `scripts/create-packed-app.sh` and builds it for Android.
The native release gate uses the example’s pinned `0.37.2` runtime; package/typecheck success does not verify native compatibility.

The example's `link:..` dependency supports local development. Metro also resolves an installed tarball through its normal package entry.
It does not replace `nitro-webview` with a fixed repository source path.
Before release, install the packed tarball in a separate native app and run both platform builds and the normal-root smoke checks.
Match that artifact and all required results to the release SHA. A missing, skipped, or failed required check blocks release.
The manual release workflow requires ESLint, ktlint, TypeScript checks, and Android JVM and iOS Swift unit tests before preparing the release candidate.
It repeats codegen and package checks on the version commit, then requires both packed native regression suites before tagging or publishing.

## E2E tests

The primary native regression suite runs through the example app's normal
AppRegistry root. `Regression verification` shows each case's PASS/FAIL result and
uploads progress and final results to a local fixture server. It checks real native
callbacks, methods, storage, navigation, and Android renderer recovery.

Install dependencies first. Build and install the example app on a booted target
before running the suite. Run these commands from the repository root:

```sh
yarn install && yarn prepare
(cd example && yarn install)

# iOS: use the UDID of an already booted simulator.
SIM_UDID='<booted-simulator-udid>'
(cd example/ios && bundle install && bundle exec pod install)
xcodebuild -workspace example/ios/example.xcworkspace -scheme example \
  -configuration Debug -sdk iphonesimulator \
  -destination "platform=iOS Simulator,id=$SIM_UDID" \
  -derivedDataPath example/ios/build CODE_SIGNING_ALLOWED=NO build
xcrun simctl install "$SIM_UDID" \
  example/ios/build/Build/Products/Debug-iphonesimulator/example.app
node example/scripts/run-regression.mjs ios "$SIM_UDID"

# Android: use the serial of an already booted emulator or connected device.
ANDROID_SERIAL='<booted-device-serial>'
(cd example/android && ./gradlew :app:assembleDebug --no-daemon)
adb -s "$ANDROID_SERIAL" install -r \
  example/android/app/build/outputs/apk/debug/app-debug.apk
node example/scripts/run-regression.mjs android "$ANDROID_SERIAL"

# Fixture and runner host tests need no device.
node --test example/scripts/__tests__/*.test.mjs
```

The runner uses `agent-device@0.17.4` to open the app and select `Run regression`.
It starts the fixture on port 8098 and Metro on port 8081. Its Metro process uses
two workers and a 768 MiB Node heap limit. It can reuse Metro from this example
directory, leaving that process running. It refuses an unrelated Metro process.
Android uses explicit-device `adb reverse` for both ports. Cleanup stops only the
runner's own processes and session, leaving the device booted.

The full runner polls for up to 600 seconds after launch. Success requires all 41 named Android cases
or all 36 named iOS cases, with `complete: true` and every `ok: true`. Missing,
incomplete, duplicate, or failed cases make the command fail. Android includes an
actual renderer crash, stale-ref checks, and an explicit fresh-view retry.
The full history case uses a real native tap because
[Chromium can skip history entries created without user activation](https://chromium.googlesource.com/chromium/src/+/refs/heads/lkgr/docs/history_manipulation_intervention.md).

Each run first removes only prior evidence with its own `<platform>-regression-`
prefix. Evidence is saved in `example/artifacts/`: `<platform>-regression-results.json`,
`<platform>-regression-requests.json`, `<platform>-regression-success.png`, and UI,
fixture, and Metro logs. A successful run fails if it cannot save its device screenshot.
Failures also save a screenshot and native logs when available. Fixture request records include
cookie names and authorization match/count fields, without cookie or authorization
values.

CI uses the `ios-core` profile for iOS. It builds a Release app with an embedded
JavaScript bundle, then creates a dedicated simulator. The runner launches the app
with `SIMCTL_CHILD_NITRO_REGRESSION_PROFILE=ios-core`; the AppRegistry root starts
the checks without Metro or an XCTest UI driver. The runner requires all 32 core
cases within 180 seconds after launch and stops on the first failure. History and
download controls use DOM clicks through the production `evaluateJavaScript` API.
This profile does not verify trusted user gestures.

Four OS UI cases remain in the full profile: popup user activation, background and
resume, file chooser cancellation, and fullscreen exit and unmount. Run the E2E
workflow manually with `ios_profile=full` to include them. Core results explicitly
record `profile: ios-core`; the release gate rejects missing, failed, or mismatched
coverage. Successful core runs save results, fixture requests, and logs; screenshots
are diagnostic only on failure.

To run the core profile locally, install a Release simulator build, then run:

```sh
node example/scripts/run-regression.mjs ios "$SIM_UDID" ios-core
```

CI invokes this runner on every PR for Android. iOS runs on pushes to main and PRs
with the `e2e-ios` label. `.github/workflows/e2e.yml` builds, installs, runs, and
uploads evidence. `.github/workflows/ci.yml` also runs the fixture and runner host
tests.

The remaining [react-native-harness](https://github.com/callstackincubator/react-native-harness) tests in
`example/src/__tests__/*.harness.tsx` are mount smoke checks. They do not verify
load, message, or HTTP-error callbacks. Use the AppRegistry regression suite for
that coverage.

## Performance comparison with React Native WebView

The opt-in Harness suite compares Nitro WebView with the example's pinned
`react-native-webview` version. Build and install the example again after adding
this native dependency. Use the Debug build commands in the E2E section above.
The performance suite uses inline HTML and needs no fixture server.
Stop other Metro processes before starting Harness.

Run from `example/` with a booted target:

```sh
# Use the serial of a running Android emulator (adb devices).
ANDROID_SERIAL=emulator-5554 yarn test:performance:android

# Use the name and iOS version of an existing simulator (xcrun simctl list devices available).
SIM_DEVICE='<simulator-name>' SIM_OS='<ios-version>' yarn test:performance:ios

# Protocol tests run on the host without a device.
yarn test --runInBand src/__tests__/performanceProtocol.test.ts
```

Each payload size gets its own fresh 320 × 320 WebView. Both implementations
use the same inline page, settings, and request/echo protocol. The first pair for
each payload is discarded to warm the process. Six measured pairs alternate
implementation order; payload order rotates across rounds.

Each mounted view records two distinct phases:

1. **Post-mount:** the first 10 verified round trips after Harness render and the
   page's ready message, without warmup or a settling delay. This is initial
   message delivery on a fresh view, not cold app startup or view-creation time.
2. **Steady-state:** on that same view, wait 100 ms after the post-mount phase,
   perform 20 additional warmup round trips, then record 30 round trips. The term
   describes this fixed settling protocol; it does not assert adaptive convergence.

At each of 64 B, 1 KiB, and 64 KiB, each implementation has 60 post-mount and
180 steady-state samples per complete run. Both phases retain all recorded
samples. Warmup responses are also checked for correctness. After the steady-state
round trips, one warmup burst and one measured burst each return 128 responses.
Burst throughput is reported only for this settled phase.

The round-trip timer starts immediately before RN calls `postMessage` and ends
when RN receives the page response. Request serialization precedes the timer.
Timing includes framework dispatch and scheduling. Burst timing includes the
outbound request and delivery of all 128 responses. Every response must have the
expected request ID, index, and exact payload. Missing responses time out;
duplicate, reordered, and invalid responses fail the run. Validation contributes
processing overhead between messages for both implementations.

`renderToReadyMs` measures Harness render dispatch through receipt of the page's
ready message after script injection. It does not measure first paint, cold app
startup, or isolated native view creation. Each raw mount also records
`readyToFirstRequestMs`, the delay between page ready and its first request,
so Harness render scheduling is visible. There are 18 measured views per
implementation, with six views and six burst samples per payload size.
Repeat complete runs before interpreting tail percentiles.

The suite writes schema version 2 of `webview-performance.json` into the app's
document directory. Raw per-view arrays and summaries keep
`postMountRoundTripMs` and `steadyStateRoundTripMs` separate. The report includes
p50/p95, library versions, OS, Hermes, Fabric, and the actual `__DEV__` value.
Failure reports have `complete: false` and no success summary. A new run removes
the previous report before measurements begin. To copy a report to the host,
run from `example/`:

```sh
mkdir -p artifacts
adb -s emulator-5554 exec-out run-as com.example cat files/webview-performance.json \
  > artifacts/android-performance.json

SIM_UDID='<simulator-udid>'
APP_DATA=$(xcrun simctl get_app_container "$SIM_UDID" org.reactjs.native.example.example data)
cp "$APP_DATA/Documents/webview-performance.json" artifacts/ios-performance.json
```

Harness 1.3.0 serves development bundles through Metro. These measurements are
exploratory comparisons under Harness overhead. They are not Release benchmarks.
Use matching physical devices and a separately verified Release measurement path
before publishing performance claims. CPU, frame timing, memory, and sustained
rate-controlled traffic are outside this suite.

## Android renderer recovery

Use the normal example app and select **Android renderer recovery verification**.
This screen runs under the React root registered in `index.js`.
Use Android API 26 or later and a development build for the crash button.

1. Start `node example/e2e-server.mjs` from the repository root.
2. For a connected Android device, run `adb reverse tcp:8099 tcp:8099`.
3. Tap **Load GET**. Check `LOAD`, `END`, and `MESSAGE echo:mount:1` in the log.
4. Tap **Crash renderer**. This development-only button loads `chrome://crash` inside the WebView.
5. Check that the app survives, the recovery screen appears, and the exit count increases once.
6. Tap **Check old ref**. The log must contain a `NitroWebViewState` rejection.
7. Tap **Retry GET**. Check a new mount, `freshRef=true`, load events, and a message echo.
8. Return to the demo list after the crash, then open the panel again to check cleanup during unmount.

The screen sends only GET requests. Retry requires an explicit user action and creates a fresh WebView with a new React `key`.
The app clears its active ref on renderer exit. It retains one old ref only for the development check and releases it after recovery.
Remounting does not restore history or page input. Apps that use POST sources must choose retry data and timing themselves.
`chrome://crash` can affect several WebViews that share one renderer. Each affected instance must handle its own event.
Record the build SHA, Android version, System WebView version, and observed log with device results.
