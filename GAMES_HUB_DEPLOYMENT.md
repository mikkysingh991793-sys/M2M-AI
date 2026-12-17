# M2M Games Hub — Architecture, Security & Multi-Platform Deployment Guide

## 1. Architecture Overview
**M2M Games Hub** is integrated cleanly inside the existing **M2M AI** ecosystem (`src/pages/GamesHubPage.tsx`) without altering existing AI tools, authentication, Google Workspace, or billing routes.

- **Web & Desktop Browser**: React 19 + TypeScript + Phaser 4 (`2D`), Three.js (`3D` & Simulation), Live WebSocket Multiplayer (`/ws/games`), and Origin-Isolated HTML5/Unity WebGL Sandbox (`/public/sandbox-game-runner.html`).
- **Mobile Packaging (Android & iOS)**: Capacitor (`capacitor.config.ts`) wrapping `dist/` (`com.m2mai.app`) alongside existing `android-apk/` and `ios-app/` manifests.
- **Windows Desktop Packaging**: Tauri (`desktop-tauri/`) pointing to `dist/` with native WebView2 WebGL acceleration.
- **Legal & Monetization**: 100% Free-to-Play + policy-compliant Ads (`AdSense` web / `AdMob` mobile). Zero real-money gaming, gambling, betting, wagering, or cash withdrawals. Kids 3+ games strictly enforce non-personalized ads.

---

## 2. Firebase Project & Security Setup

- **Project ID**: `inlaid-chord-zdrm3`
- **Firestore Database ID**: `ai-studio-caf00d3c-1dc6-4033-b0b3-1f4ac40cc295`
- **Firestore Rules**: `firestore.rules` (deployed & validated with `eslint-plugin-security-rules`)
- **Storage Rules**: `storage.rules` (enforces 5 MB image / 25 MB game package caps, isolated per `developerUid`, admin-only writes to `games_approved/`)

### Deploy Firebase Storage Rules, Hosting & Cloud Functions
1. Upgrade Firebase project to **Blaze** (required for Cloud Functions v2 & Cloud Storage buckets).
2. Install Firebase CLI and authenticate:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use inlaid-chord-zdrm3
   ```
3. Build & deploy rules + hosting + functions:
   ```bash
   npm run build
   cd functions && npm install && npm run build && cd ..
   firebase deploy --only firestore:rules,storage,hosting,functions
   ```

### Enable Firebase App Check (Recommended before Public Launch)
1. Open **Firebase Console -> App Check** -> register Web app with **reCAPTCHA Enterprise** (or reCAPTCHA v3), Android with **Play Integrity**, and iOS with **App Attest**.
2. Set `VITE_FIREBASE_APPCHECK_KEY` in environment variables (or `recaptchaSiteKey` in `firebase-applet-config.json`).

---

## 3. AdSense & AdMob Configuration

Do NOT use placeholder clickable ads. The Hub renders live ad units only after valid Publisher & Slot IDs are saved:
1. Create an approved **Google AdSense** publisher account (`ca-pub-...`) and banner/interstitial ad unit slots.
2. Create **Google AdMob** Android & iOS app entries (`ca-app-pub-...`) and ensure your `app-ads.txt` / `ads.txt` is published on the domain root.
3. Open **M2M Games Hub -> Admin Console -> AdSense / AdMob**, enter your live IDs, keep **Kids Non-Personalized Ads** enabled, and toggle **Enable Live AdSense / AdMob Inventory Slots**.

---

## 4. Mobile & Desktop Build Commands

### Android APK / Play Store AAB (Capacitor + Gradle)
```bash
npx cap add android
npm run cap:sync
npm run cap:android
```
In Android Studio: add your **AdMob App ID** (`APPLICATION_ID`) inside `android/app/src/main/AndroidManifest.xml`, configure Play App Signing keystore, and generate a release `.aab` / `.apk`.

### iOS App Store IPA (Capacitor + Xcode on macOS)
```bash
npx cap add ios
npm run cap:sync
npm run cap:ios
```
In Xcode: configure Apple Developer Signing Team, add `GADApplicationIdentifier` and `SKAdNetworkItems` in `Info.plist`, and Archive -> Distribute.

### Windows PC Installer (`.msi` / `.exe` via Tauri)
Requires Windows 10/11 + Rust toolchain + MSVC Build Tools + WebView2:
```bash
npm run build
cd desktop-tauri && cargo tauri build
```

---

## 5. Automated Firestore Backups & Monitoring

Schedule daily automated Cloud Firestore exports to a dedicated GCS bucket (`gs://inlaid-chord-zdrm3-backups`):
```bash
gcloud firestore schedules create \
  --database=ai-studio-caf00d3c-1dc6-4033-b0b3-1f4ac40cc295 \
  --recurrence=daily \
  --retention=14d \
  --location=us-central1
```
Monitor Express & WebSocket health live via `GET /api/games/health` and inspect immutable Admin actions inside Firestore `gamesAuditLogs`.
