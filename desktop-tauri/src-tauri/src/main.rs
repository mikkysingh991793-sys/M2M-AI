#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use tauri::WebviewUrl;
use tauri::WebviewWindowBuilder;

#[derive(Serialize)]
struct BrowserRuntimeInfo {
    app_name: &'static str,
    tagline: &'static str,
    os: &'static str,
    arch: &'static str,
    native_engine: &'static str,
    doh_supported: bool,
}

#[tauri::command]
fn m2m_browser_runtime_info() -> BrowserRuntimeInfo {
    let native_engine = if cfg!(target_os = "windows") {
        "Microsoft Edge WebView2 (Chromium / Blink)"
    } else if cfg!(target_os = "macos") {
        "Apple WKWebView (WebKit)"
    } else {
        "WebKitGTK (Linux Native Web Engine)"
    };

    BrowserRuntimeInfo {
        app_name: "M2M Browser",
        tagline: "Browse Beyond Limits.",
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        native_engine,
        doh_supported: true,
    }
}

#[tauri::command]
fn m2m_browser_open_window(
    app: tauri::AppHandle,
    label: String,
    target_url: String,
    title: Option<String>,
) -> Result<String, String> {
    let trimmed = target_url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http:// and https:// URLs are permitted in native M2M Browser windows.".to_string());
    }
    let parsed = trimmed
        .parse::<tauri::Url>()
        .map_err(|e| format!("Invalid URL: {e}"))?;
    let safe_label: String = label
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(36)
        .collect();
    let window_label = if safe_label.is_empty() {
        "m2m-browser-tab".to_string()
    } else {
        safe_label
    };

    let win_title = title.unwrap_or_else(|| "M2M Browser — Browse Beyond Limits.".to_string());
    WebviewWindowBuilder::new(&app, &window_label, WebviewUrl::External(parsed))
        .title(win_title)
        .inner_size(1280.0, 840.0)
        .min_inner_size(800.0, 560.0)
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to create native browser window: {e}"))?;

    Ok(window_label)
}

#[derive(Serialize)]
struct DohProviderSpec {
    id: &'static str,
    name: &'static str,
    endpoint: &'static str,
    filtering: bool,
    chromium_flags: [&'static str; 2],
}

#[tauri::command]
fn m2m_browser_doh_config() -> Vec<DohProviderSpec> {
    vec![
        DohProviderSpec {
            id: "cloudflare",
            name: "Cloudflare (1.1.1.1)",
            endpoint: "https://cloudflare-dns.com/dns-query",
            filtering: false,
            chromium_flags: [
                "--dns-over-https-mode=secure",
                "--dns-over-https-templates=https://cloudflare-dns.com/dns-query",
            ],
        },
        DohProviderSpec {
            id: "google",
            name: "Google Public DNS",
            endpoint: "https://dns.google/dns-query",
            filtering: false,
            chromium_flags: [
                "--dns-over-https-mode=secure",
                "--dns-over-https-templates=https://dns.google/dns-query",
            ],
        },
        DohProviderSpec {
            id: "quad9",
            name: "Quad9 (9.9.9.9)",
            endpoint: "https://dns.quad9.net/dns-query",
            filtering: true,
            chromium_flags: [
                "--dns-over-https-mode=secure",
                "--dns-over-https-templates=https://dns.quad9.net/dns-query",
            ],
        },
    ]
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            m2m_browser_runtime_info,
            m2m_browser_open_window,
            m2m_browser_doh_config
        ])
        .run(tauri::generate_context!())
        .expect("error while running M2M desktop application");
}
