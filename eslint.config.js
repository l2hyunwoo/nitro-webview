const rnFlat = require('@react-native/eslint-config/flat')
const prettierPlugin = require('eslint-plugin-prettier')

module.exports = [
  ...rnFlat,
  {
    plugins: { prettier: prettierPlugin },
    rules: {
      'prettier/prettier': [
        'warn',
        {
          quoteProps: 'consistent',
          singleQuote: true,
          tabWidth: 2,
          trailingComma: 'es5',
          useTabs: false,
          semi: false,
        },
      ],
    },
  },
  {
    // Type-level test files use `void` expressions to assert assignability.
    files: ['**/*.type-test.ts'],
    rules: { 'no-void': 'off' },
  },
  {
    // The CLI is plain Node.js, and the root Babel preset is only for the example app.
    files: ['packages/react-native/bin/**/*.js'],
    languageOptions: {
      parserOptions: {
        requireConfigFile: false,
        babelOptions: { babelrc: false, configFile: false },
      },
    },
  },
  {
    ignores: [
      'node_modules/',
      '**/lib/',
      '**/nitrogen/',
      'example/',
      'example-nitro-ui/',
      'build/',
      'website/.vitepress/dist/',
      'website/.vitepress/cache/',
      'website/node_modules/',
      '.yarn/',
      // Gradle test reports drop HTML+JS artifacts under android/build/.
      '**/android/build/',
      '**/babel.config.js',
      '**/react-native.config.js',
      'eslint.config.js',
    ],
  },
]
