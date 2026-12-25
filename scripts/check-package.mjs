// Installs a packed package in an empty project and compiles its public types there.
//
// Usage: node scripts/check-package.mjs <react-native|nitro-ui>
//
// PACKAGE_HOST_VERSION (React Native or NitroUI) and PACKAGE_REACT_VERSION choose the
// versions; the defaults are the versions the package develops with. npm rejects a
// version outside the peer ranges. Native code is not compiled.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const host = process.argv[2]
assert(
  ['react-native', 'nitro-ui'].includes(host),
  'Usage: node scripts/check-package.mjs <react-native|nitro-ui>'
)
const directory = fileURLToPath(
  new URL(`../packages/${host}/`, import.meta.url)
)
const { devDependencies, peerDependencies } = JSON.parse(
  readFileSync(join(directory, 'package.json'), 'utf8')
)
const hostPackages =
  host === 'react-native'
    ? ['react-native']
    : ['nitro-ui-core', 'nitro-ui-renderer']
const versions = {
  'typescript': devDependencies.typescript,
  '@types/react': devDependencies['@types/react'],
  ...Object.fromEntries(
    Object.keys(peerDependencies).map((name) => [name, devDependencies[name]])
  ),
}
for (const name of hostPackages)
  versions[name] = process.env.PACKAGE_HOST_VERSION ?? versions[name]
versions.react = process.env.PACKAGE_REACT_VERSION ?? versions.react
for (const name of Object.keys(peerDependencies))
  assert(versions[name], `Missing devDependency for the peer ${name}`)

const consumer = mkdtempSync(join(tmpdir(), 'nitro-webview-package-'))
const run = (command, args, options) =>
  execFileSync(command, args, { cwd: consumer, stdio: 'inherit', ...options })
try {
  // npm 10 runs `prepare` even with --ignore-scripts, so do not parse its output.
  run('npm', ['pack', '--ignore-scripts', '--pack-destination', consumer], {
    cwd: directory,
  })
  const tarball = readdirSync(consumer).find((name) => name.endsWith('.tgz'))
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'nitro-webview-consumer-check', private: true })
  )
  copyFileSync(
    join(directory, 'type-tests/public-api.tsx'),
    join(consumer, 'public-api.tsx')
  )
  writeFileSync(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        noEmit: true,
        strict: true,
        skipLibCheck: true,
        jsx: 'react-jsx',
        module: 'esnext',
        moduleResolution: 'bundler',
        target: 'esnext',
        esModuleInterop: true,
        ...(host === 'nitro-ui' && { customConditions: ['nitro-ui'] }),
      },
      files: ['public-api.tsx'],
    })
  )
  run('npm', [
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--save-exact',
    `./${tarball}`,
    ...Object.entries(versions).map(([name, version]) => `${name}@${version}`),
  ])
  run('npm', ['ls', '--depth=0'])
  run('npx', ['--no-install', 'tsc', '--project', 'tsconfig.json'])
  console.log(`Package check passed: ${tarball}`)
} finally {
  rmSync(consumer, { recursive: true, force: true })
}
