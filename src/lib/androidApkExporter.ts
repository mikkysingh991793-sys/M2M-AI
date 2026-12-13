export const M2M_PUBLIC_APP_URL =
  'https://ais-pre-7zzocm5h26lfsvbgkjri6x-808479319165.asia-southeast1.run.app';

export interface AndroidApkConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  targetUrl?: string;
  permissions: {
    internet: boolean;
    camera: boolean;
    microphone: boolean;
    location?: boolean;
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

export function buildStandaloneM2mFallbackHtml(
  appName = 'M2M AI',
  liveUrl = M2M_PUBLIC_APP_URL
): string {
  const safeTitle = appName.replace(/[<>&"]/g, '').trim() || 'M2M AI';
  const safeUrl = liveUrl.replace(/["<>]/g, '').trim() || M2M_PUBLIC_APP_URL;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    body { background: #090d16; color: #f8fafc; min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; text-align: center; }
    .card { width: 100%; max-width: 420px; background: #111827; border: 1px solid #1e293b; border-radius: 18px; padding: 24px; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; color: #60a5fa; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 10px; }
    h1 { font-size: 22px; font-weight: 800; margin-bottom: 10px; }
    p { font-size: 13px; line-height: 1.55; color: #94a3b8; margin-bottom: 18px; }
    .btn { display: block; width: 100%; background: #1d4ed8; color: #fff; border: 0; border-radius: 12px; padding: 13px 16px; font-size: 14px; font-weight: 700; text-decoration: none; cursor: pointer; }
    .btn:active { background: #1e40af; }
    .sub { margin-top: 12px; font-size: 11px; color: #64748b; word-break: break-all; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Standalone Android App</div>
    <h1>${safeTitle}</h1>
    <p>You are currently offline or the cloud workspace could not be reached. Check your mobile data or Wi-Fi connection and tap Retry to launch M2M AI full-screen.</p>
    <button class="btn" type="button" onclick="window.location.href='${safeUrl}'">Reconnect to M2M AI</button>
    <p class="sub">${safeUrl}</p>
  </div>
</body>
</html>`;
}

export function buildAndroidApkProjectFiles(
  htmlContent: string,
  config: AndroidApkConfig
): ZipEntryInput[] {
  const safeName = config.appName.replace(/["<>]/g, '').trim() || 'M2M AI';
  const safePkg = sanitizePackageName(config.packageName);
  const pkgPath = safePkg.replace(/\./g, '/');
  const safeVersion = config.versionName.replace(/[^0-9.a-zA-Z-]/g, '').trim() || '1.0.0';
  const safeCode = Math.max(1, Math.trunc(Number(config.versionCode) || 1));
  const targetUrl = (config.targetUrl || M2M_PUBLIC_APP_URL).replace(/["\\]/g, '').trim();

  const permissionLines: string[] = [];
  if (config.permissions.internet) {
    permissionLines.push('    <uses-permission android:name="android.permission.INTERNET" />');
    permissionLines.push('    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />');
    permissionLines.push('    <uses-permission android:name="android.permission.WAKE_LOCK" />');
    permissionLines.push('    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />');
    permissionLines.push('    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />');
    permissionLines.push('    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
  }
  if (config.permissions.camera) {
    permissionLines.push('    <uses-permission android:name="android.permission.CAMERA" />');
    permissionLines.push('    <uses-feature android:name="android.hardware.camera" android:required="false" />');
  }
  if (config.permissions.microphone) {
    permissionLines.push('    <uses-permission android:name="android.permission.RECORD_AUDIO" />');
    permissionLines.push('    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />');
    permissionLines.push('    <uses-feature android:name="android.hardware.microphone" android:required="false" />');
  }
  if (config.permissions.location !== false) {
    permissionLines.push('    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />');
    permissionLines.push('    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />');
    permissionLines.push('    <uses-feature android:name="android.hardware.location.gps" android:required="false" />');
  }

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${permissionLines.join('\n')}
    <application
        android:allowBackup="true"
        android:label="${safeName}"
        android:usesCleartextTraffic="true"
        android:supportsRtl="true"
        android:hardwareAccelerated="true"
        android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|keyboardHidden|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const mainActivityKt = `package ${safePkg}

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.view.View
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var wakeLock: PowerManager.WakeLock? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingGeoOrigin: String? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val runtimePermissionCode = 4001
    private val fileChooserCode = 4002
    private val liveAppUrl = "${targetUrl}"

    private fun requiredAndroidPermissions(): Array<String> {
        val perms = mutableListOf<String>()
        ${config.permissions.microphone ? 'perms.add(Manifest.permission.RECORD_AUDIO)' : ''}
        ${config.permissions.camera ? 'perms.add(Manifest.permission.CAMERA)' : ''}
        ${config.permissions.location !== false ? 'perms.add(Manifest.permission.ACCESS_FINE_LOCATION); perms.add(Manifest.permission.ACCESS_COARSE_LOCATION)' : ''}
        return perms.toTypedArray()
    }

    private fun ensureRuntimePermissionsOnLaunch() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        val missing = requiredAndroidPermissions().filter {
            checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), runtimePermissionCode)
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "WakelockTimeout")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ensureRuntimePermissionsOnLaunch()

        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "M2MAI::BackgroundMediaLock")
            if (wakeLock?.isHeld == false) wakeLock?.acquire()
        } catch (_: Exception) {}

        webView = object : WebView(this) {
            override fun onWindowVisibilityChanged(visibility: Int) {
                // Keep media songs and videos running when user switches apps or returns to home screen
                super.onWindowVisibilityChanged(View.VISIBLE)
            }
        }
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        // Prevent Chrome-like "Copy/Download/Open in Chrome" popups when holding album artwork
        webView.setOnLongClickListener {
            val result = webView.hitTestResult
            result.type == WebView.HitTestResult.IMAGE_TYPE ||
                result.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
        }

        // Automatically export all M2Mtube & Web downloads directly into Android File Manager / Downloads folder
        webView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            try {
                val request = DownloadManager.Request(Uri.parse(url))
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrBlank()) request.addRequestHeader("Cookie", cookies)
                if (!userAgent.isNullOrBlank()) request.addRequestHeader("User-Agent", userAgent)
                request.setMimeType(mimetype)
                request.setTitle(fileName)
                request.setDescription("Exported by M2M AI to File Manager")
                request.allowScanningByMediaScanner()
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                Toast.makeText(this, "Saving to Downloads: " + fileName, Toast.LENGTH_SHORT).show()
            } catch (_: Exception) {
                Toast.makeText(this, "Download queued in browser", Toast.LENGTH_SHORT).show()
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme in listOf("upi", "tez", "phonepe", "paytmmp", "mailto", "tel", "whatsapp", "intent")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {}
                    return true
                }
                val host = uri.host?.lowercase() ?: ""
                if (host.contains("accounts.google.com") || host.contains("stripe.com")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {}
                    return true
                }
                return false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    view?.loadUrl("file:///android_asset/index.html")
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    startActivityForResult(intent, fileChooserCode)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        val needed = mutableListOf<String>()
                        for (res in request.resources) {
                            if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                            ) {
                                needed.add(Manifest.permission.RECORD_AUDIO)
                            }
                            if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                                checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                            ) {
                                needed.add(Manifest.permission.CAMERA)
                            }
                        }
                        if (needed.isNotEmpty()) {
                            pendingWebPermissionRequest = request
                            requestPermissions(needed.toTypedArray(), runtimePermissionCode)
                            return@runOnUiThread
                        }
                    }
                    request.grant(request.resources)
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                if (callback == null) return
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                    checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
                    checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    requestPermissions(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        ),
                        runtimePermissionCode
                    )
                    return
                }
                callback.invoke(origin, true, false)
            }
        }

        webView.loadUrl(liveAppUrl)
        setContentView(webView)
    }

    override fun onPause() {
        super.onPause()
        // Keep WebView active so songs & videos continue playing when app is minimized
        webView.resumeTimers()
    }

    override fun onDestroy() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
        super.onDestroy()
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == fileChooserCode) {
            val result = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            filePathCallback?.onReceiveValue(result)
            filePathCallback = null
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == runtimePermissionCode) {
            val req = pendingWebPermissionRequest
            pendingWebPermissionRequest = null
            if (req != null) {
                val allGranted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
                if (allGranted) {
                    req.grant(req.resources)
                } else {
                    req.deny()
                }
            }
            val geoCallback = pendingGeoCallback
            val geoOrigin = pendingGeoOrigin
            pendingGeoCallback = null
            pendingGeoOrigin = null
            if (geoCallback != null) {
                val geoGranted = grantResults.isNotEmpty() && grantResults.any { it == PackageManager.PERMISSION_GRANTED }
                geoCallback.invoke(geoOrigin, geoGranted, false)
            }
        }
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
rootProject.name = "${safeName.replace(/[^a-zA-Z0-9_-]/g, '') || 'M2MAI'}"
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
          name: ${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'm2m-ai'}-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`;

  const readmeMd = `# ${safeName} — Standalone Android APK Project

- **Package ID**: \`${safePkg}\`
- **Version**: \`${safeVersion}\` (${safeCode})
- **Live Cloud URL**: \`${targetUrl}\`

## Option 1: Build APK Online with GitHub Actions (No PC Setup Needed)
1. Upload this \`android-apk\` folder to a GitHub repository.
2. Open the **Actions** tab -> click **Build Android APK** -> **Run workflow**.
3. Download \`app-debug.apk\` from the completed job artifacts and share/install on any Android phone.

## Option 2: Build APK Locally with Android Studio
1. Open the \`android-apk\` folder in **Android Studio** (or install Gradle + Android SDK 35).
2. Run:
   \`\`\`bash
   gradle assembleDebug
   \`\`\`
3. Your installable APK will be saved at:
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

export function downloadStandaloneM2mAndroidApkZip(
  targetUrl = M2M_PUBLIC_APP_URL
): void {
  const fallbackHtml = buildStandaloneM2mFallbackHtml('M2M AI', targetUrl);
  downloadAndroidApkProjectZip(fallbackHtml, {
    appName: 'M2M AI',
    packageName: 'com.m2mai.app',
    versionName: '1.0.0',
    versionCode: 1,
    targetUrl,
    permissions: {
      internet: true,
      camera: true,
      microphone: true,
      location: true,
    },
  });
}
