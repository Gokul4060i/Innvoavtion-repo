// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  // @brightnest/shared is resolved by Metro (metro.config.js) and Jest (moduleNameMapper), not node_modules.
  { rules: { 'import/no-unresolved': ['error', { ignore: ['^@brightnest/shared$'] }] } },
  { ignores: ['dist-native/*', 'dist-web/*', 'dist-web-e2e/*', '.expo/*'] },
  { files: ['__tests__/**', 'jest.setup.js'], languageOptions: { globals: { jest: 'readonly', test: 'readonly', expect: 'readonly', beforeEach: 'readonly', afterEach: 'readonly' } } },
]);
