// Metro configuration. The app imports `@brightnest/shared` from ../packages/shared (plain JS, no
// dependencies), which lives outside this project folder, so Metro must watch and resolve it.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, '../packages/shared');

config.watchFolders = [...(config.watchFolders || []), shared];
config.resolver.extraNodeModules = { ...(config.resolver.extraNodeModules || {}), '@brightnest/shared': shared };

module.exports = config;
