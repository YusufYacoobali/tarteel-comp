const {
  withProjectBuildGradle,
  withMainApplication,
  withPodfile,
} = require("expo/config-plugins");

function insert(contents, anchor, insertion) {
  if (contents.includes(insertion.trim())) return contents;
  if (!anchor.test(contents))
    throw new Error(
      "ORT integration needs review: native template changed at " + anchor,
    );
  return contents.replace(anchor, (match) => match + "\n" + insertion);
}

module.exports = (config) => {
  config = withProjectBuildGradle(config, (mod) => {
    const fix = `subprojects { p ->
  if (p.name == 'onnxruntime-react-native') {
    p.ext.VersionNumber = org.gradle.util.internal.VersionNumber
    p.configurations.configureEach { resolutionStrategy.force 'com.microsoft.onnxruntime:onnxruntime-android:1.24.3' }
  }
}`;
    if (!mod.modResults.contents.includes(fix))
      mod.modResults.contents = mod.modResults.contents.replace(
        /^allprojects\s*\{/m,
        fix + "\n\nallprojects {",
      );
    if (!mod.modResults.contents.includes(fix))
      throw new Error("Android ORT build template changed");
    return mod;
  });
  config = withMainApplication(config, (mod) => {
    mod.modResults.contents = insert(
      mod.modResults.contents,
      /PackageList\(this\)\.packages\.apply\s*\{/,
      "              add(ai.onnxruntime.reactnative.OnnxruntimePackage())",
    );
    return mod;
  });
  return withPodfile(config, (mod) => {
    let contents = insert(
      mod.modResults.contents,
      /^target .+ do$/m,
      "  pod 'onnxruntime-c', :podspec => '../plugins/onnxruntime-c.podspec.json'",
    );
    contents = insert(
      contents,
      /post_install do \|installer\|/,
      `    installer.pods_project.targets.select { |t| t.name == 'onnxruntime-react-native' }.each do |target|
      target.build_configurations.each do |c|
        c.build_settings['OTHER_CFLAGS'] = "$(inherited) -include #{File.expand_path('../plugins/ort-rn-compat.h', __dir__)}"
      end
    end`,
    );
    mod.modResults.contents = contents;
    return mod;
  });
};
