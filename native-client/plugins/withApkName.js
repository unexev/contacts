const { withAppBuildGradle } = require('expo/config-plugins');

// Names the built APK after the app (e.g. amich-1.0.0.apk) instead of app-release.apk.
const MARKER = '// withApkName';

module.exports = function withApkName(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.contents.includes(MARKER)) return cfg;
    const name = String(config.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    cfg.modResults.contents += `
${MARKER}
android.applicationVariants.all { variant ->
    variant.outputs.all { outputFileName = "${name}-\${variant.versionName}.apk" }
}
`;
    return cfg;
  });
};
