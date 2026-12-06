const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.blockList = /[/\\]archive[/\\]recovered[/\\].*/;
module.exports = config;
