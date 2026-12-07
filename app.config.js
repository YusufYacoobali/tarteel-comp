const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
module.exports = ({ config }) => {
  let appRevision = "unknown";
  try {
    appRevision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: __dirname,
      encoding: "utf8",
    }).trim();
  } catch {}
  const script = readFileSync(
    require.resolve("./scripts/package-sdk.sh"),
    "utf8",
  );
  const expectedSdk = /tilawa-core-(.+)\.tgz$/.exec(
    require("./package.json").dependencies["@tilawa/core"],
  )?.[1];
  return {
    ...config,
    extra: {
      ...config.extra,
      expectedSdk,
      appRevision,
      expectedEngine: /^engine_revision=([0-9a-f]{40})$/m.exec(script)?.[1],
      sdkRevision: /^revision=([0-9a-f]{40})$/m.exec(script)?.[1],
    },
  };
};
