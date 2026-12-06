const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const defaults = config.resolver.blockList ?? [];
config.resolver.blockList = [
  ...(Array.isArray(defaults) ? defaults : [defaults]),
  /[/\\]archive[/\\]recovered(?:[/\\]|$)/,
  /[/\\]\.data-cache(?:[/\\]|$)/,
  /[/\\](?:android|ReactAndroid)[/\\](?:app[/\\])?(?:\.cxx|\.gradle|build)(?:[/\\]|$)/,
  /[/\\]ReactAndroid[/\\]hermes-engine[/\\](?:\.cxx|build)(?:[/\\]|$)/,
  /[/\\]react-native[/\\]sdks[/\\]hermes[/\\]meta-hermes-[^/\\]+(?:[/\\]|$)/,
];
module.exports = config;
