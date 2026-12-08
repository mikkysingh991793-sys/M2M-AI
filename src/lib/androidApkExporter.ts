export interface AndroidApkConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  permissions: {
    internet: boolean;
    camera: boolean;
    microphone: boolean;
  };
}

interface ZipEntryInput {
  path: string;
  content: string;
}

// CRC-32 lookup table for valid standard ZIP archives
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBlob(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new ArrayBuffer(30);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (uncompressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    const localHeaderBytes = new Uint8Array(localHeader);
    localChunks.push(localHeaderBytes, nameBytes, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new ArrayBuffer(46);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    centralChunks.push(new Uint8Array(centralHeader), nameBytes);
    offset += localHeaderBytes.length + nameBytes.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const chunk of centralChunks) {
    centralSize += chunk.length;
  }

  const endRecord = new ArrayBuffer(22);
  const ev = new DataView(endRecord);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const parts: BlobPart[] = [
    ...localChunks.map((u) => new Uint8Array(u)),
    ...centralChunks.map((u) => new Uint8Array(u)),
    endRecord,
  ];
  return new Blob(parts, { type: 'application/zip' });
}

export function sanitizePackageName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
    .split('.')
    .filter(Boolean)
    .map((seg) => (/^[a-z]/.test(seg) ? seg : `app${seg}`));
  if (cleaned.length < 2) {
    return 'com.m2mai.app';
  }
  return cleaned.slice(0, 4).join('.');
}

export function buildDefaultM2mAndroidShellHtml(appName = 'M2M Mobile App'): string {
  const safeTitle = appName.replace(/[<>&"]/g, '').trim() || 'M2M Mobile App';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    body { background: #0b1020; color: #f8fafc; min-height: 100vh; display: flex; flex-direction: column; }
    header { padding: 16px; background: #111827; border-bottom: 1px solid #1f2937; display: flex; align-items: center; justify-content: space-between; }
    header h1 { font-size: 16px; font-weight: 700; }
    main { flex: 1; padding: 16px; display: grid; gap: 12px; align-content: start; }
    .card { background: #161f33; border: 1px solid #26324d; border-radius: 14px; padding: 14px; }
    .card h2 { font-size: 14px; margin-bottom: 6px; color: #93c5fd; }
    .card p { font-size: 12px; line-height: 1.5; color: #cbd5e1; }
    .row { display: flex; gap: 8px; margin-top: 10px; }
    input { flex: 1; background: #0b1020; border: 1px solid #334155; color: #fff; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
    button { background: #2563eb; color: #fff; border: 0; border-radius: 10px; padding: 10px 14px; font-size: 13px; font-weight: 600; }
    ul { list-style: none; display: grid; gap: 8px; margin-top: 10px; }
    li { background: #0f172a; padding: 10px 12px; border-radius: 10px; font-size: 13px; display: flex; justify-content: space-between; align-items: center; }
  </style>
</head>
<body>
  <header>
    <h1>${safeTitle}</h1>
    <span style="font-size:11px;color:#34d399;font-weight:600;">Android Ready</span>
  </header>
  <main>
    <div class="card">
      <h2>Quick Notes &amp; Offline Tasks</h2>
      <p>Packaged inside Android WebView with localStorage persistence.</p>
      <div class="row">
        <input id="noteInput" type="text" placeholder="Add a quick note..." />
        <button id="addBtn" type="button">Add</button>
      </div>
      <ul id="noteList"></ul>
    </div>
  </main>
  <script>
    (function(){
      var key = 'm2m_android_notes_v1';
      var list = document.getElementById('noteList');
      var input = document.getElementById('noteInput');
      var notes = [];
      try { notes = JSON.parse(localStorage.getItem(key) || '[]'); } catch(e) {}
      function render() {
        list.innerHTML = notes.map(function(n, idx){
          return '<li><span>' + n.replace(/</g,'&lt;') + '</span><button type="button" onclick="window.__delNote(' + idx + ')" style="background:#dc2626;padding:4px 8px;font-size:11px;">Del</button></li>';
        }).join('');
      }
      window.__delNote = function(idx) {
        notes.splice(idx, 1);
        try { localStorage.setItem(key, JSON.stringify(notes)); } catch(e) {}
        render();
      };
      document.getElementById('addBtn').onclick = function() {
        var v = (input.value || '').trim();
        if (!v) return;
        notes.unshift(v);
        input.value = '';
        try { localStorage.setItem(key, JSON.stringify(notes)); } catch(e) {}
        render();
      };
      render();
    })();
  </script>
</body>
</html>`;
}

export function buildAndroidApkProjectFiles(
  htmlContent: string,
  config: AndroidApkConfig
): ZipEntryInput[] {
  const safeName = config.appName.replace(/["<>]/g, '').trim() || 'M2M AI App';
  const safePkg = sanitizePackageName(config.packageName);
  const pkgPath = safePkg.replace(/\./g, '/');
  const safeVersion = config.versionName.replace(/[^0-9.a-zA-Z-]/g, '').trim() || '1.0.0';
  const safeCode = Math.max(1, Math.trunc(Number(config.versionCode) || 1));

  const permissionLines: string[] = [];
  if (config.permissions.internet) {
    permissionLines.push('    <uses-permission android:name="android.permission.INTERNET" />');
  }
  if (config.permissions.camera) {
    permissionLines.push('    <uses-permission android:name="android.permission.CAMERA" />');
  }
  if (config.permissions.microphone) {
    permissionLines.push('    <uses-permission android:name="android.permission.RECORD_AUDIO" />');
  }

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${permissionLines.join('\n')}
    <application
        android:allowBackup="true"
        android:label="${safeName}"
        android:supportsRtl="true"
        android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const mainActivityKt = `package ${safePkg}

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {
    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            mediaPlaybackRequiresUserGesture = false
        }
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.grant(request.resources)
            }
        }
        webView.loadUrl("file:///android_asset/index.html")
        setContentView(webView)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
`;

  const appGradle = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${safePkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${safePkg}"
        minSdk = 24
        targetSdk = 35
        versionCode = ${safeCode}
        versionName = "${safeVersion}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}
`;

  const rootGradle = `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`;

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${safeName.replace(/[^a-zA-Z0-9_-]/g, '') || 'M2MApp'}"
include(":app")
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
`;

  const githubWorkflow = `name: Build Android APK
on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'
      - name: Build Debug APK
        run: gradle assembleDebug
      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'm2m-app'}-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`;

  const readmeMd = `# ${safeName} — Android APK Project

Package ID: \`${safePkg}\`
Version: \`${safeVersion}\` (${safeCode})

## Option 1: Build APK with GitHub Actions (No local Android Studio needed)
1. Push this extracted folder to a GitHub repository.
2. Open the **Actions** tab -> click **Build Android APK** -> **Run workflow**.
3. Download \`app-debug.apk\` directly from the completed workflow artifacts and install on your Android phone.

## Option 2: Build APK Locally
1. Open this folder in **Android Studio** (or install Gradle + Android SDK 35).
2. Run:
   \`\`\`bash
   gradle assembleDebug
   \`\`\`
3. Your installable APK will be generated at:
   \`app/build/outputs/apk/debug/app-debug.apk\`
`;

  return [
    { path: 'settings.gradle.kts', content: settingsGradle },
    { path: 'build.gradle.kts', content: rootGradle },
    { path: 'gradle.properties', content: gradleProperties },
    { path: 'app/build.gradle.kts', content: appGradle },
    { path: 'app/src/main/AndroidManifest.xml', content: manifestXml },
    { path: `app/src/main/java/${pkgPath}/MainActivity.kt`, content: mainActivityKt },
    { path: 'app/src/main/assets/index.html', content: htmlContent },
    { path: '.github/workflows/build-apk.yml', content: githubWorkflow },
    { path: 'BUILD_APK.md', content: readmeMd },
  ];
}

export function downloadAndroidApkProjectZip(
  htmlContent: string,
  config: AndroidApkConfig
): void {
  const files = buildAndroidApkProjectFiles(htmlContent, config);
  const zipBlob = createZipBlob(files);
  const slug =
    config.appName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'm2m-android-app';
  const url = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-android-apk-project.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
