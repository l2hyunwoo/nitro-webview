const path = require('path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')

const root = path.resolve(__dirname, '..')

/**
 * @type {import('metro-config').MetroConfig}
 */
const config = {
  projectRoot: __dirname,
  maxWorkers: 2,
  watchFolders: [root],

  resolver: {
    // Harness removes blockList; linked library peers must still use the app's copies.
    resolveRequest(context, rawModuleName, platform) {
      // scripts/smoke.sh starts Metro with NITRO_SMOKE=1 so the debug app loads
      // the smoke runner in place of the demo UI without native or index.js changes.
      const moduleName =
        process.env.NITRO_SMOKE === '1' &&
        rawModuleName === './App' &&
        context.originModulePath === path.join(__dirname, 'index.js')
          ? './src/smoke/SmokeApp'
          : rawModuleName
      const shared = [
        'react',
        'react-native',
        'react-native-nitro-modules',
      ].some(name => moduleName === name || moduleName.startsWith(`${name}/`))
      return context.resolveRequest(
        shared ? { ...context, disableHierarchicalLookup: true } : context,
        moduleName,
        platform
      )
    },
    blockList: [
      new RegExp(`${root}/node_modules/.*`),
      new RegExp(`${root}/android/build/.*`),
      new RegExp(`${root}/ios/build/.*`),
    ],

    nodeModulesPaths: [
      path.resolve(__dirname, 'node_modules'),
      path.resolve(root, 'node_modules'),
    ],
  },

  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }),
  },
}

module.exports = mergeConfig(getDefaultConfig(__dirname), config)
