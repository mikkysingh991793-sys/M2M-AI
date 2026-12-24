package com.m2mai.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Environment
import android.view.Gravity
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.webkit.CookieManager
import android.app.AlertDialog
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.net.http.SslError
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.concurrent.thread

/**
 * M2M Browser — Native Android Chromium/Blink WebView Browser Activity.
 * Supports multi-tab switching, Desktop User-Agent toggle, Safe Browsing,
 * strict TLS validation, HTTPS-First mixed content blocking, DownloadManager
 * with risky-file warnings, Biometric privacy lock, and free DoH diagnostics.
 */
class M2MBrowserActivity : Activity() {

    private data class BrowserTabItem(
        val id: String,
        val webView: WebView,
        var title: String = "New Tab"
    )

    private val tabs = mutableListOf<BrowserTabItem>()
    private var activeTabIndex = 0
    private var desktopMode = false
    private var privacyLocked = false
    private var httpsFirst = true
    private var selectedDohProvider = "cloudflare"

    private val dohEndpoints = linkedMapOf(
        "cloudflare" to "https://cloudflare-dns.com/dns-query",
        "google" to "https://dns.google/dns-query",
        "quad9" to "https://dns.quad9.net/dns-query"
    )

    private val riskyExtensions = listOf(
        ".apk", ".aab", ".exe", ".msi", ".bat", ".cmd", ".ps1", ".jar", ".sh", ".iso"
    )

    private lateinit var webContainer: FrameLayout
    private lateinit var urlInput: EditText
    private lateinit var progressBar: ProgressBar
    private lateinit var tabCountBtn: Button
    private lateinit var desktopToggleBtn: Button
    private lateinit var lockBanner: LinearLayout

    private val mobileUa by lazy { WebSettings.getDefaultUserAgent(this) }
    private val desktopUa =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B1020"))
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(12, 16, 12, 12)
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#101629"))
        }

        val backBtn = Button(this).apply {
            text = "◀"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                val wv = currentWebView()
                if (wv?.canGoBack() == true) wv.goBack()
            }
        }

        val fwdBtn = Button(this).apply {
            text = "▶"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                val wv = currentWebView()
                if (wv?.canGoForward() == true) wv.goForward()
            }
        }

        urlInput = EditText(this).apply {
            hint = "Search or enter URL..."
            setHintTextColor(Color.parseColor("#94A3B8"))
            setTextColor(Color.WHITE)
            setSingleLine(true)
            imeOptions = EditorInfo.IME_ACTION_GO
            setBackgroundColor(Color.parseColor("#1E293B"))
            setPadding(24, 14, 24, 14)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            setOnEditorActionListener { _, actionId, event ->
                if (actionId == EditorInfo.IME_ACTION_GO ||
                    (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
                ) {
                    navigateToInput(text.toString())
                    true
                } else {
                    false
                }
            }
        }

        desktopToggleBtn = Button(this).apply {
            text = "Mob"
            setTextColor(Color.parseColor("#38BDF8"))
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { toggleDesktopMode() }
        }

        val dnsBtn = Button(this).apply {
            text = "DNS"
            setTextColor(Color.parseColor("#16C7DF"))
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { showDnsSettingsDialog() }
        }

        tabCountBtn = Button(this).apply {
            text = "1"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#8055F7"))
            setOnClickListener { openNewTab("https://m2mai.online/?tool=browser") }
        }

        val lockBtn = Button(this).apply {
            text = "🔒"
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { requestBiometricLockToggle() }
        }

        topBar.addView(backBtn)
        topBar.addView(fwdBtn)
        topBar.addView(urlInput)
        topBar.addView(desktopToggleBtn)
        topBar.addView(dnsBtn)
        topBar.addView(tabCountBtn)
        topBar.addView(lockBtn)

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 6)
        }

        lockBanner = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0B1020"))
            visibility = LinearLayout.GONE
            val title = TextView(this@M2MBrowserActivity).apply {
                text = "M2M Browser Privacy Lock Active"
                setTextColor(Color.WHITE)
                textSize = 18f
                gravity = Gravity.CENTER
            }
            val unlockBtn = Button(this@M2MBrowserActivity).apply {
                text = "Unlock with Biometrics"
                setOnClickListener { unlockWithBiometricPrompt() }
            }
            addView(title)
            addView(unlockBtn)
        }

        webContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        root.addView(topBar)
        root.addView(progressBar)
        root.addView(lockBanner, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(webContainer)
        setContentView(root)

        val initialUrl = intent?.dataString?.takeIf {
            it.startsWith("http://") || it.startsWith("https://")
        } ?: "https://m2mai.online/?tool=browser"

        openNewTab(initialUrl)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val url = intent?.dataString?.takeIf {
            it.startsWith("http://") || it.startsWith("https://")
        }
        if (url != null) openNewTab(url)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfiguredWebView(): WebView {
        return WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.userAgentString = if (desktopMode) desktopUa else mobileUa
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                settings.safeBrowsingEnabled = true
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.mixedContentMode =
                    if (httpsFirst) WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    else WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            }
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    progressBar.progress = newProgress
                    progressBar.visibility = if (newProgress in 1..99) ProgressBar.VISIBLE else ProgressBar.GONE
                }

                override fun onReceivedTitle(view: WebView?, title: String?) {
                    tabs.getOrNull(activeTabIndex)?.title = title ?: "M2M Browser"
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: return false
                    if (scheme == "http" || scheme == "https") {
                        urlInput.setText(uri.toString())
                        return false
                    }
                    // Block unsafe schemes such as javascript:, data:, file:
                    return true
                }

                // Never disable TLS verification or bypass invalid SSL certificates
                override fun onReceivedSslError(
                    view: WebView?,
                    handler: SslErrorHandler?,
                    error: SslError?
                ) {
                    handler?.cancel()
                    AlertDialog.Builder(this@M2MBrowserActivity)
                        .setTitle("Connection Blocked — Invalid Certificate")
                        .setMessage("This website's HTTPS certificate could not be verified. M2M Browser blocked the connection to keep your data safe.")
                        .setPositiveButton("OK", null)
                        .show()
                }
            }

            setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
                if (!url.startsWith("http://") && !url.startsWith("https://")) return@setDownloadListener
                val filename = URLUtil.guessFileName(url, contentDisposition, mimetype)
                val lowerUrl = url.lowercase()
                val isRisky = lowerUrl.startsWith("http://") || riskyExtensions.any { lowerUrl.contains(it) }

                val enqueueDownload = {
                    val request = DownloadManager.Request(Uri.parse(url)).apply {
                        setMimeType(mimetype)
                        addRequestHeader("User-Agent", userAgent)
                        setTitle(filename)
                        setDescription("Downloading via M2M Browser")
                        setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
                    }
                    val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                    dm.enqueue(request)
                    Toast.makeText(this@M2MBrowserActivity, "Downloading $filename", Toast.LENGTH_SHORT).show()
                }

                if (isRisky) {
                    AlertDialog.Builder(this@M2MBrowserActivity)
                        .setTitle("Verify Download Safety")
                        .setMessage("'$filename' uses an unencrypted HTTP link or an executable/installer file type. Only download files from publishers you trust.")
                        .setPositiveButton("Download Anyway") { _, _ -> enqueueDownload() }
                        .setNegativeButton("Cancel", null)
                        .show()
                } else {
                    enqueueDownload()
                }
            }
        }
    }

    private fun showDnsSettingsDialog() {
        val labels = arrayOf(
            "Cloudflare (1.1.1.1) — Non-filtering",
            "Google Public DNS — Non-filtering",
            "Quad9 (9.9.9.9) — Security-filtering",
            "Test Selected DoH Resolver",
            "Clear Cookies & Browser Cache"
        )
        AlertDialog.Builder(this)
            .setTitle("DoH & Privacy Settings ($selectedDohProvider)")
            .setItems(labels) { _, which ->
                when (which) {
                    0 -> {
                        selectedDohProvider = "cloudflare"
                        Toast.makeText(this, "DoH check set to Cloudflare. For system-wide DoH, enable Android Private DNS (one.one.one.one).", Toast.LENGTH_LONG).show()
                    }
                    1 -> {
                        selectedDohProvider = "google"
                        Toast.makeText(this, "DoH check set to Google DNS. For system-wide DoH, enable Android Private DNS (dns.google).", Toast.LENGTH_LONG).show()
                    }
                    2 -> {
                        selectedDohProvider = "quad9"
                        Toast.makeText(this, "DoH check set to Quad9 (security-filtering). For system-wide DoH, enable Android Private DNS (dns.quad9.net).", Toast.LENGTH_LONG).show()
                    }
                    3 -> testAndroidDohConnectivity()
                    4 -> {
                        CookieManager.getInstance().removeAllCookies(null)
                        CookieManager.getInstance().flush()
                        tabs.forEach { it.webView.clearCache(true) }
                        Toast.makeText(this, "Cookies and browser cache cleared.", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun testAndroidDohConnectivity() {
        val provider = selectedDohProvider
        val endpoint = dohEndpoints[provider] ?: "https://cloudflare-dns.com/dns-query"
        // Minimal valid RFC 8484 wireformat A-record query for example.com (RD=1, AD=1)
        val wireQueryB64 = "AAABIAABAAAAAAAAB2V4YW1wbGUDY29tAAABAAE"
        val queryUrl = when (provider) {
            "google" -> "https://dns.google/resolve?name=${URLEncoder.encode("example.com", "UTF-8")}&type=A"
            "quad9" -> "$endpoint?dns=$wireQueryB64"
            else -> "$endpoint?name=${URLEncoder.encode("example.com", "UTF-8")}&type=A"
        }
        Toast.makeText(this, "Testing $provider DoH...", Toast.LENGTH_SHORT).show()
        thread {
            val startMs = System.currentTimeMillis()
            val message = try {
                val conn = (URL(queryUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 4500
                    readTimeout = 4500
                    instanceFollowRedirects = false
                    if (provider == "cloudflare") {
                        setRequestProperty("Accept", "application/dns-json")
                    } else if (provider == "quad9") {
                        setRequestProperty("Accept", "application/dns-message")
                    }
                }
                val code = conn.responseCode
                val latency = System.currentTimeMillis() - startMs
                conn.disconnect()
                if (code in 200..299) {
                    "$provider reachable in ${latency} ms over HTTPS (HTTP $code). Note: Android WebView uses OS Private DNS for page loads."
                } else {
                    "$provider returned HTTP $code (${latency} ms)."
                }
            } catch (e: Exception) {
                "$provider check failed: ${e.message}"
            }
            runOnUiThread {
                AlertDialog.Builder(this)
                    .setTitle("DNS-over-HTTPS Check")
                    .setMessage(message)
                    .setPositiveButton("OK", null)
                    .show()
            }
        }
    }

    private fun openNewTab(url: String) {
        val wv = createConfiguredWebView()
        tabs.add(BrowserTabItem("tab_${System.currentTimeMillis()}", wv, url))
        switchToTab(tabs.lastIndex)
        wv.loadUrl(url)
    }

    private fun switchToTab(index: Int) {
        if (index !in tabs.indices) return
        activeTabIndex = index
        webContainer.removeAllViews()
        val wv = tabs[index].webView
        webContainer.addView(
            wv,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        )
        urlInput.setText(wv.url ?: "")
        tabCountBtn.text = tabs.size.toString()
    }

    private fun currentWebView(): WebView? = tabs.getOrNull(activeTabIndex)?.webView

    private fun navigateToInput(raw: String) {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return
        val target = when {
            trimmed.startsWith("http://") || trimmed.startsWith("https://") -> trimmed
            trimmed.contains(".") && !trimmed.contains(" ") -> "https://$trimmed"
            else -> "https://www.google.com/search?q=${Uri.encode(trimmed)}"
        }
        currentWebView()?.loadUrl(target)
    }

    private fun toggleDesktopMode() {
        desktopMode = !desktopMode
        desktopToggleBtn.text = if (desktopMode) "PC" else "Mob"
        tabs.forEach { tab ->
            tab.webView.settings.userAgentString = if (desktopMode) desktopUa else mobileUa
        }
        currentWebView()?.reload()
    }

    private fun requestBiometricLockToggle() {
        if (!privacyLocked) {
            privacyLocked = true
            webContainer.visibility = FrameLayout.GONE
            lockBanner.visibility = LinearLayout.VISIBLE
        } else {
            unlockWithBiometricPrompt()
        }
    }

    private fun unlockWithBiometricPrompt() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val prompt = BiometricPrompt.Builder(this)
                .setTitle("M2M Browser Lock")
                .setSubtitle("Verify identity to open browser tabs")
                .setNegativeButton("Cancel", mainExecutor) { _, _ -> }
                .build()
            prompt.authenticate(
                CancellationSignal(),
                mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                        privacyLocked = false
                        lockBanner.visibility = LinearLayout.GONE
                        webContainer.visibility = FrameLayout.VISIBLE
                    }
                }
            )
        } else {
            privacyLocked = false
            lockBanner.visibility = LinearLayout.GONE
            webContainer.visibility = FrameLayout.VISIBLE
        }
    }

    override fun onBackPressed() {
        val wv = currentWebView()
        if (wv?.canGoBack() == true) {
            wv.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
