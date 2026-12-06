import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { runLoggedCommand } from './run-regression.mjs';

// The first boot of a runtime on a fresh runner image can take minutes, so CI starts it
// before the app build and waits for it afterwards.
export const BOOT_WAIT_MS = 300000;

export async function startSimulator(command, publish) {
  const udid = (
    await command(
      [
        'create',
        'NitroWebView-E2E',
        'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
        process.env.SIM_RUNTIME ??
          'com.apple.CoreSimulator.SimRuntime.iOS-26-1',
      ],
      20000,
    )
  ).trim();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(udid))
    throw new Error('simctl create did not return a simulator UUID');
  // Publish before boot so workflow cleanup also covers boot failures.
  publish(udid);
  await command(['boot', udid], 20000);
  return udid;
}

export async function waitForSimulator(command, udid) {
  await command(['bootstatus', udid, '-b'], BOOT_WAIT_MS);
  return udid;
}

export async function prepareSimulator(command, publish) {
  return waitForSimulator(command, await startSimulator(command, publish));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const commands = new Set();
  const command = (args, timeoutMs) =>
    runLoggedCommand('xcrun', ['simctl', ...args], {
      output: process.stdout,
      commands,
      timeoutMs,
      logPath: 'workflow output',
    });
  const mode = process.argv[2] ?? 'prepare';
  if (mode === 'wait') {
    if (!process.env.SIM_UDID) throw new Error('SIM_UDID must be set');
    await waitForSimulator(command, process.env.SIM_UDID);
  } else {
    if (!process.env.GITHUB_ENV) throw new Error('GITHUB_ENV must be set');
    const publish = udid =>
      appendFileSync(process.env.GITHUB_ENV, `SIM_UDID=${udid}\n`);
    if (mode === 'start') await startSimulator(command, publish);
    else if (mode === 'prepare') await prepareSimulator(command, publish);
    else throw new Error(`Unknown mode: ${mode}`);
  }
}
