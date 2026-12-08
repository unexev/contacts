const { withAndroidManifest } = require('expo/config-plugins');

// Android 11+ hides other apps unless the manifest names them.
const PACKAGES = ['com.whatsapp', 'com.whatsapp.w4b'];

module.exports = function withWhatsAppQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries ??= [{}];
    const query = manifest.queries[0];
    query.package ??= [];
    for (const name of PACKAGES) {
      if (!query.package.some((p) => p.$['android:name'] === name)) query.package.push({ $: { 'android:name': name } });
    }
    return cfg;
  });
};
