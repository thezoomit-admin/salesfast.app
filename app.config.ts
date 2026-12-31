import { ExpoConfig, ConfigContext } from 'expo/config';

import { blue } from './src/theme/colors';

// app.config runs in Node, but the app tsconfig has no @types/node.
declare const require: (id: 'fs') => { existsSync: (path: string) => boolean };
const { existsSync } = require('fs');

const isDevClientBuild = process.env.EAS_BUILD_PROFILE === 'development';

/**
 * Firebase config for Android push (FCM). Download it from the Firebase
 * console (Android app id com.salesfast.crm). On EAS it can come from a
 * file env var (GOOGLE_SERVICES_JSON) so the file never needs to be committed.
 */
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ??
  // Expo evaluates app config with the project root as cwd.
  (existsSync('./google-services.json')
    ? './google-services.json'
    : undefined);

/**
 * An Android build without Firebase still installs and shows the in-app inbox,
 * but it can never get a push token, so no notification reaches the phone.
 * Stop that build on EAS instead of shipping it. Checked only on the build
 * server, where GOOGLE_SERVICES_JSON is available; dev clients may skip push.
 */
if (
  process.env.EAS_BUILD === 'true' &&
  process.env.EAS_BUILD_PLATFORM === 'android' &&
  !isDevClientBuild &&
  !googleServicesFile
) {
  throw new Error(
    'google-services.json is missing, so this APK could not receive push ' +
      'notifications. Add it to salesfast.app/ or set the GOOGLE_SERVICES_JSON ' +
      'EAS file variable (Firebase Android app com.salesfast.crm).'
  );
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Salesfast- CRM',
  slug: 'salesfast',
  version: '1.0.2',
  // Android versionCode / iOS buildNumber — shown on App info.
  // Bump with each store / APK release.
  owner: 'zoomits-team',
  orientation: 'portrait',
  icon: './assets/images/salesfast-app-logo.png',
  scheme: 'salesfast',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.salesfastcrm',
    buildNumber: '9',
  },
  android: {
    package: 'com.salesfast.crm',
    // Local builds: scripts/build-android-local.mjs sets ANDROID_VERSION_CODE.
    versionCode: Number(process.env.ANDROID_VERSION_CODE || 12),
    adaptiveIcon: {
      // White plate matches salesfast-app-logo.png (corners under the Android mask).
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/salesfast-app-logo.png',
      monochromeImage: './assets/images/salesfast-mark-white.png',
    },
    predictiveBackGestureEnabled: false,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    permissions: [
      'READ_CALL_LOG',
      // "Is this your lead?" prompt: who is calling, and skip saved contacts.
      'READ_PHONE_STATE',
      'READ_CONTACTS',
      'POST_NOTIFICATIONS',
      'RECORD_AUDIO',
      'MODIFY_AUDIO_SETTINGS',
    ],
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-audio',
      {
        microphonePermission:
          'Allow Salesfast to record voice notes for leads.',
        recordAudioAndroid: true,
      },
    ],
    'expo-document-picker',
    [
      'expo-image-picker',
      {
        photosPermission: 'Allow Salesfast to attach photos and videos to chats.',
        cameraPermission: 'Allow Salesfast to take photos and videos for chats.',
        microphonePermission: 'Allow Salesfast to record voice notes for leads.',
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/images/salesfast-mark.png',
        resizeMode: 'contain',
        backgroundColor: '#FFFFFF',
      },
    ],
    'expo-secure-store',
    [
      // Transparent system nav (edge-to-edge). Don't force a contrast scrim
      // so the brand strip under AppTabBar stays visible (bKash-style).
      'expo-navigation-bar',
      {
        enforceContrast: false,
        style: 'light',
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: blue[500],
        defaultChannel: 'default',
      },
    ],
    ...(isDevClientBuild ? (['expo-dev-client'] as const) : []),
    [
      'expo-build-properties',
      {
        android: {
          // Keep APK small: one ABI + R8 + resource shrink + compress native libs
          buildArchs: ['arm64-v8a'],
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          enablePngCrunchInReleaseBuilds: true,
          useLegacyPackaging: true,
          // Network inspector is a dev-client debugging aid only.
          networkInspector: isDevClientBuild,
          // React Native ships its own consumer R8 rules; a blanket keep on
          // com.facebook.react.** stopped R8 from shrinking the whole RN layer.
          extraProguardRules: [
            '-keep class expo.modules.androidcalllog.** { *; }',
            // Expo creates this view by reflection. R8 otherwise drops the
            // constructor and login (pull-to-refresh) crashes on open.
            '-keep class expo.modules.swiperefresh.** { *; }',
            '-keepclassmembers class expo.modules.swiperefresh.** { public <init>(...); }',
            '-dontwarn com.facebook.react.**',
          ].join('\n'),
        },
      },
    ],
    // No GIF/WebP decoders, English-only resources (see plugin).
    './plugins/withAndroidReleaseSize.js',
    // Release manifest: https only. Debug manifest keeps cleartext for Metro.
    './plugins/withAndroidNoCleartext.js',
    // APK/AAB → SalesFast-CRM-v{version}.apk (version from app.config.ts)
    './plugins/withSalesFastApkName.js',
    // Play upload key from credentials/android/keystore.properties
    './plugins/withAndroidReleaseSigning.js',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    // Installed APKs (EAS) use staging. Local Expo Go can override via .env.
    apiUrl:
      process.env.EXPO_PUBLIC_API_URL ??
      'https://salesfastapi-dev.thezoomit.com/api',
    eas: {
      projectId:
        process.env.EAS_PROJECT_ID ?? '46fc7cfe-7e09-4e83-8129-1e101cc3ae3f',
    },
  },
});

