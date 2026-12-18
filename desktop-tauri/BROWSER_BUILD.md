# M2M Browser — Native Desktop Build Guide (Windows, macOS & Linux)

**Official Brand:** M2M Browser — *Browse Beyond Limits.*  
**Parent Ecosystem:** M2M AI (`https://m2mai.online`)

---

## 1. Native Engine Architecture per Desktop OS
Instead of wrapping pages inside restricted iframes, the Tauri v2 native desktop shell (`desktop-tauri/`) binds to each operating system's genuine hardware-accelerated browser engine:

| Platform | Native Engine | Package Targets |
| --- | --- | --- |
| **Windows 10 / 11** | Microsoft Edge **WebView2 (Chromium / Blink)** | `.msi`, `.exe` (NSIS) |
| **macOS 12+** | Apple **WKWebView (WebKit)** | `.dmg`, `.app` (Universal `aarch64` + `x86_64`) |
| **Linux** | **WebKitGTK** | `.AppImage`, `.deb`, `.rpm` |

Native Rust IPC commands exposed in `src-tauri/src/main.rs`:
- `m2m_browser_runtime_info` — reports exact OS, CPU architecture, and native WebView engine.
- `m2m_browser_open_window` — opens isolated native browser windows directly to verified `https://` / `http://` origins without `X-Frame-Options` restrictions.

---

## 2. Prerequisites & Local Build Commands

### Windows 10 & 11
1. Install **Rust** (`rustup`), **Node.js 20+**, and **Microsoft Visual Studio C++ Build Tools**.
2. Edge WebView2 Runtime is pre-installed on Windows 11 and modern Windows 10 builds.
3. Run:
   ```bash
   cd desktop-tauri
   npm install
   npx tauri build
   ```
4. Output bundles appear in `src-tauri/target/release/bundle/msi/` and `bundle/nsis/`.

### macOS
1. Install **Xcode Command Line Tools** (`xcode-select --install`) and **Rust**.
2. Build universal binary:
   ```bash
   rustup target add aarch64-apple-darwin x86_64-apple-darwin
   cd desktop-tauri
   npx tauri build --target universal-apple-darwin
   ```

### Linux (Ubuntu / Debian / Fedora)
1. Install system WebKitGTK libraries:
   ```bash
   sudo apt update && sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
   ```
2. Build packages:
   ```bash
   cd desktop-tauri
   npx tauri build
   ```

---

## 3. Chromium Extension Compatibility Roadmap (Manifest V3)
- WebView2/WebKitGTK targets run full HTML5, ES2024, WebAssembly, and WebRTC natively.
- Signed Manifest V3 companion extensions for Chromium desktop browsers (`m2m-extension/`) authenticate against `/api/browser/ai-assist` using Firebase ID tokens so users can summon the **M2M AI Sidebar**, **Phishing Shield**, and **Encrypted Vault** across standard Chrome/Edge/Brave profiles.
