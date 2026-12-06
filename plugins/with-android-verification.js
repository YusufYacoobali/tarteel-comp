const {
  withSettingsGradle,
  withAppBuildGradle,
  withMainApplication,
} = require("expo/config-plugins");

module.exports = (config) => {
  if (process.env.TILAWAH_ANDROID_VERIFICATION !== "1") return config;
  config = withSettingsGradle(config, (mod) => {
    const start = "includeBuild('../node_modules/react-native')";
    if (!mod.modResults.contents.includes(start)) {
      mod.modResults.contents += `
${start} {
  dependencySubstitution {
    substitute(module("com.facebook.react:react-native")).using(project(":packages:react-native:ReactAndroid"))
    substitute(module("com.facebook.react:react-android")).using(project(":packages:react-native:ReactAndroid"))
    substitute(module("com.facebook.react:hermes-android")).using(project(":packages:react-native:ReactAndroid:hermes-engine"))
  }
}
`;
    }
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    if (!/^\s*debuggableVariants = \[\]/m.test(mod.modResults.contents)) {
      const key = "react {";
      if (!mod.modResults.contents.includes(key))
        throw Error("React Gradle template changed");
      mod.modResults.contents = mod.modResults.contents.replace(
        key,
        key +
          '\n    debuggableVariants = []\n    extraPackagerArgs = ["--max-workers", "2"]',
      );
    }
    return mod;
  });
  return withMainApplication(config, (mod) => {
    const key = "context = applicationContext,";
    if (!mod.modResults.contents.includes(key))
      throw Error("Expo React host template changed");
    if (!mod.modResults.contents.includes("useDevSupport = false"))
      mod.modResults.contents = mod.modResults.contents.replace(
        key,
        key + "\n      useDevSupport = false,",
      );
    return mod;
  });
};
