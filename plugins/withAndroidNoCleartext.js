const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Release builds talk only to the https production API.
 * android/app/src/debug/AndroidManifest.xml keeps cleartext for Metro.
 */
function withAndroidNoCleartext(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$['android:usesCleartextTraffic'] = 'false';
    }
    return cfg;
  });
}

module.exports = withAndroidNoCleartext;
