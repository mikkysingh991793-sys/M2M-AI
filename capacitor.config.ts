import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.m2mai.app',
  appName: 'M2M AI & Games Hub',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#101629',
      showSpinner: false,
    },
    AdMob: {
      // Configure live AdMob App IDs via AndroidManifest.xml / Info.plist and Admin Console
      androidAppId: process.env.VITE_ADMOB_ANDROID_APP_ID || '',
      iosAppId: process.env.VITE_ADMOB_IOS_APP_ID || '',
    },
  },
};

export default config;
