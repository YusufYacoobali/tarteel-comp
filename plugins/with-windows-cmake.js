const { withProjectBuildGradle } = require("expo/config-plugins");

module.exports = (config) =>
  withProjectBuildGradle(config, (mod) => {
    const apply = `if (System.getProperty("os.name").startsWith("Windows")) {
  apply from: rootProject.file("../plugins/windows-cmake.gradle")
}`;
    // The root plugins can evaluate :app immediately. Register finalizeDsl first.
    const rootPlugin = /^apply plugin:/m;
    const contents = mod.modResults.contents;
    const pluginIndex = contents.search(rootPlugin);
    if (pluginIndex === -1)
      throw new Error("Windows CMake setup needs the Android root plugin block");
    const currentIndex = contents.indexOf(apply);
    if (currentIndex === -1 || currentIndex > pluginIndex) {
      mod.modResults.contents = contents
        .replace(apply, "")
        .trimEnd()
        .replace(rootPlugin, apply + "\n\n$&") + "\n";
    }
    return mod;
  });
