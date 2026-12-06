const { withProjectBuildGradle } = require("expo/config-plugins");

module.exports = (config) =>
  withProjectBuildGradle(config, (mod) => {
    const apply = `if (System.getProperty("os.name").startsWith("Windows")) {
  apply from: rootProject.file("../plugins/windows-cmake.gradle")
}`;
    if (!mod.modResults.contents.includes(apply)) {
      mod.modResults.contents += "\n" + apply + "\n";
    }
    return mod;
  });
