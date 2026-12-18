# M2M AI — Standalone Android APK Project

- **Package ID**: `com.m2mai.app`
- **Live Cloud URL**: `https://m2m-ai.ai.studio`

This folder is placed directly in the **Code** section (`android-apk/`) so you can download or compile your standalone Android APK cleanly.

## Option 1: Compile `app-debug.apk` Free via GitHub Actions (Recommended, No Local SDK Required)
1. Upload the `android-apk` folder to a new GitHub repository.
2. Open the **Actions** tab on GitHub, click **Build Android APK**, and select **Run workflow**.
3. Wait ~2 minutes and download `m2m-ai-apk` containing `app-debug.apk`.
4. Send `app-debug.apk` to your phone or share it publicly with anyone to install directly!

## Option 2: Compile `app-debug.apk` Locally in Android Studio
1. Open the `android-apk` folder inside **Android Studio**.
2. Wait for Gradle sync or run:
   ```bash
   gradle assembleDebug
   ```
3. Your compiled APK is written to:
   `app/build/outputs/apk/debug/app-debug.apk`

## Option 3: Instant Zero-Compile Phone App (No Chrome Bars)
Open `https://m2m-ai.ai.studio` in Chrome on any Android phone, tap **⋮ Menu -> Install app**, and M2M AI installs directly to the home screen like YouTube or WhatsApp in standalone full-screen mode.

## M2M Studio Support
This APK includes `CAMERA`, `RECORD_AUDIO`, `READ_MEDIA_*` permissions, hardware acceleration, and `.m2mst` project MIME handling (`application/vnd.m2m.studio+json`) so projects created in Web or Windows (`desktop-tauri/`) open smoothly in **M2M Studio** on Android.

## M2M Browser Native Chromium WebView (`M2MBrowserActivity.kt`)
`app/src/main/java/com/m2mai/app/M2MBrowserActivity.kt` provides a standalone Android **Chromium/Blink `WebView`** multi-tab browser registered as an `http`/`https` browser intent handler with:
- Multi-tab container switching and hardware-accelerated navigation
- Mobile / Desktop User-Agent switching
- Native Android `DownloadManager` background file downloads
- Android `BiometricPrompt` privacy lock (`USE_BIOMETRIC`) without storing plaintext secrets


