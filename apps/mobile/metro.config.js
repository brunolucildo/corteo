const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

module.exports = withNativeWind(getDefaultConfig(__dirname), {
  input: './global.css',
  // `nativewind-env.d.ts` é versionado; sem isto o Metro reescreve o `tsconfig.json`.
  disableTypeScriptGeneration: true,
});
