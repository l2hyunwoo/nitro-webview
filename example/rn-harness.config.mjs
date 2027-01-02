import {
  androidPlatform,
  androidEmulator,
} from '@react-native-harness/platform-android'
import {
  applePlatform,
  appleSimulator,
} from '@react-native-harness/platform-apple'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const isCI = process.env.CI === 'true'

// Every run names its device, so this file does not depend on one machine.
const runner =
  /--harnessRunner[= ](\S+)/.exec(process.argv.join(' '))?.[1] ?? 'ios'
const { SIM_DEVICE, SIM_OS } = process.env
if (runner === 'ios' && !(SIM_DEVICE && SIM_OS)) {
  throw new Error(
    'Set SIM_DEVICE and SIM_OS to the name and iOS version of an existing simulator. ' +
      'List them with: xcrun simctl list devices available'
  )
}
let androidName = process.env.ANDROID_EMULATOR
if (runner === 'android' && !androidName && !process.env.ANDROID_SERIAL) {
  throw new Error(
    'Set ANDROID_SERIAL to the serial of a running emulator. List them with: adb devices'
  )
}
if (runner === 'android' && process.env.ANDROID_SERIAL) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  const adb = sdk ? path.join(sdk, 'platform-tools', 'adb') : 'adb'
  const readAdb = args =>
    execFileSync(adb, args, { encoding: 'utf8', timeout: 5000 }).trim()
  const nameOf = serial =>
    readAdb(['-s', serial, 'emu', 'avd', 'name']).split('\n')[0].trim()
  androidName = nameOf(process.env.ANDROID_SERIAL)
  if (!androidName || androidName === 'OK')
    throw new Error('ANDROID_SERIAL must identify a running emulator')
  // Harness selects by AVD name; reject ambiguity rather than use another serial.
  const matching = readAdb(['devices'])
    .split('\n')
    .slice(1)
    .filter(line => /^emulator-\S+\s+device$/.test(line.trim()))
    .map(line => line.split(/\s+/)[0])
    .filter(serial => nameOf(serial) === androidName)
  if (matching.length !== 1 || matching[0] !== process.env.ANDROID_SERIAL) {
    throw new Error(
      'ANDROID_SERIAL requires exactly one connected emulator with its AVD name'
    )
  }
}

/** @type {import('react-native-harness').HarnessConfig} */
const config = {
  entryPoint: './index.js',
  // MUST equal AppRegistry.registerComponent name === app.json "name" === "example".
  appRegistryComponentName: 'example',
  bridgeTimeout: isCI ? 120000 : 60000,
  // Only the platform in use needs a device.
  runners: [
    runner === 'ios'
      ? applePlatform({
          name: 'ios',
          device: appleSimulator(SIM_DEVICE, SIM_OS),
          bundleId: 'org.reactjs.native.example.example',
        })
      : androidPlatform({
          name: 'android',
          // Do not pass AVD settings here: with them, Harness creates a missing
          // AVD and deletes one whose settings differ.
          device: androidEmulator(androidName),
          bundleId: 'com.example',
        }),
  ],
  defaultRunner: runner,
}

export default config
