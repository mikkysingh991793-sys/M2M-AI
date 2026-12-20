# M2M Browser — Complete Architecture & Setup Guide

**Brand:** M2M Browser  
**Tagline:** *Browse Beyond Limits.*  
**Parent Ecosystem:** M2M AI (`https://m2mai.online`)  
**Scope:** Production-oriented modular browser shell integrated cleanly into M2M AI without breaking existing tools, routes, authentication, billing, Games Hub, App Store, or Developer Console.

---

## 1. System Architecture Diagram

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                        Client Platforms (Multi-Engine)                     │
│  Web App (/tool=browser)  │  Windows (WebView2)  │  macOS / iOS (WKWebView)│
│  Linux (WebKitGTK 4.1)    │  Android (Chromium WebView + DownloadManager)  │
└──────────────┬─────────────────────────────────────────────────────────────┘
               │ HTTPS + Firebase ID Token (Bearer)
               ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                     M2M Browser Modular Frontend (React)                   │
│  M2MBrowserShell ──► BrowserHomepage / BrowserInternalPages (7 views)      │
│                  ──► BrowserAiDrawer (16 modes) / BrowserQrScannerModal    │
│                  ──► browserVault.ts (PBKDF2-SHA256 + AES-256-GCM)         │
└──────────────┬─────────────────────────────────────┬───────────────────────┘
               │ REST / SSE                          │ Firebase SDK (Rules)
               ▼                                     ▼
┌────────────────────────────────┐     ┌─────────────────────────────────────┐
│   Express Backend (server.ts)  │     │    Cloud Firestore (Hardened)       │
│  /api/browser/session + /p     │     │  users/{uid}/browserBookmarks       │
│  /api/browser/inspect (Reader) │     │  users/{uid}/browserHistory (opt-in)│
│  /api/browser/search           │     │  users/{uid}/browserPrefs/default   │
│  /api/browser/suggestions      │     │  users/{uid}/browserWorkspaces      │
│  /api/browser/ai-assist (16)   │     │  users/{uid}/browserReadingNotes    │
│  /api/browser/safety-check     │     │  browserConfig/public (Admin)       │
│  /api/browser/doh (Cloudflare) │     │  browserTelemetry (Admin read/del)  │
│  /api/browser/download         │     └─────────────────────────────────────┘
└──────────────┬─────────────────┘
               │ Server-side GEMINI_API_KEY only
               ▼
┌────────────────────────────────┐
│   Gemini AI (browserAiService) │
│   <UNTRUSTED_WEBPAGE_DATA>     │
│   Prompt-Injection Isolation   │
└────────────────────────────────┘
```

---

## 2. Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4 (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`), `lucide-react`, `qrcode`, `pdf-lib`.
- **Backend:** Node.js, Express (`server.ts`), `@google/genai` (server-side only via `server/services/browserAiService.ts`).
- **Database & Auth:** Firebase Authentication + Cloud Firestore with strict user-ownership & admin security rules (`firestore.rules`).
- **Client Crypto:** Web Crypto API (`PBKDF2-SHA256`, 150,000 iterations → `AES-256-GCM` authenticated encryption).
- **Native Packaging:** Tauri v2 (Rust) for desktop, Kotlin + Android `WebView` for Android, SwiftUI + `WKWebView` for iOS/iPadOS.

---

## 3. Browser Engine Selection per Platform

| Platform | Engine | Packaging Path | Capabilities |
| :--- | :--- | :--- | :--- |
| Windows 10/11 | Microsoft Edge WebView2 (Chromium / Blink) | `/desktop-tauri` | Full HTML5, WebAssembly, WebRTC, DRM, system DNS |
| macOS | Apple `WKWebView` (WebKit) | `/desktop-tauri` | Native gestures, PiP, low-power Apple Silicon |
| Linux | WebKitGTK 4.1 | `/desktop-tauri` | Lightweight binary, encrypted DoH support |
| Android | System Chromium `WebView` | `/android-apk` | `DownloadManager`, `BiometricPrompt`, Desktop UA |
| iOS / iPadOS | Apple `WKWebView` (Policy 2.5.6 compliant) | `/ios-app` | `WKContentRuleListStore`, Face ID/Touch ID, PiP |
| Web Runtime | SSRF-hardened Proxy + Reader Mode + External Tab Handoff | `/src/components/browser/` | Zero-install workspace; transparently flags `X-Frame-Options`/DRM sites |

> **Honest Disclosure:** Standard browser iframes cannot override `X-Frame-Options` or Widevine DRM. The web version uses an isolated proxy/Reader Mode plus one-click **Open Directly** handoff; full native browsing runs on the native platform builds above.

---

## 4. Firebase Database Structure

- `users/{uid}/browserBookmarks/{id}` — Bookmarks (`title`, `url`, `folder`, `pinned`, `updatedAt`).
- `users/{uid}/browserHistory/{id}` — **Opt-in only** browsing history (only written when `syncHistoryConsent === true`).
- `users/{uid}/browserPrefs/default` — Default search engine, theme, shields, and sync toggles.
- `users/{uid}/browserWorkspaces/{id}` — Synced Tab Groups / workspaces.
- `users/{uid}/browserReadingNotes/{id}` — Saved AI notes (`kind: 'page_note'`), reading list, and **zero-plaintext encrypted vault ciphertext** (`kind: 'encrypted_vault'`, `isEncrypted: true`).
- `browserConfig/public` — Admin-managed latest version, blocked domains CSV, DoH endpoint, AI toggle.
- `browserTelemetry/{id}` — Optional crash/security reports (admin-readable & deletable).

All paths enforce `request.auth != null && request.auth.uid == userId` and strict schema bounds in `/firestore.rules`.

---

## 5. Backend API Structure (`server.ts` + `server/services/browserAiService.ts`)

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `POST/PATCH/DELETE /api/browser/session` | Public/Session | Creates isolated signed proxy session `{ sessionId, sig }`. |
| `GET /api/browser/p?ctx=&sig=&u=` | Signed Session | SSRF-hardened proxy viewport for sites allowing proxy rendering. |
| `GET /api/browser/inspect?url=` | Public | Extracts Reader Mode title, description, paragraphs, and video links. |
| `GET /api/browser/search?q=&engine=&ai=` | Public | Multi-engine search (Google, Bing, DuckDuckGo, Yahoo, Yandex, Baidu, Naver) + optional AI overview. |
| `GET /api/browser/suggestions?q=` | Public | Live omnibox autocomplete suggestions. |
| `POST /api/browser/ai-assist` | **Bearer ID Token** | 16 AI modes (`summarize`, `explain`, `translate`, `qa`, `compare_tabs`, `youtube_summary`, `extract`, `research`, `shopping`, `study`, `writing`, `coding`, `email_doc`, `pdf_qa`, `analyze`, `notes`). Enforces Pro/Ultimate gate on `compare_tabs`. |
| `GET /api/browser/safety-check?url=` | Public | Checks HTTPS, raw IP host, IDN homograph (`xn--`), phishing TLDs, embedded `@` credentials, and admin-blocked domains. Returns `riskLevel: 'safe' | 'caution' | 'warning'`. |
| `GET /api/browser/doh?host=` | Public | Encrypted DNS-over-HTTPS resolution (Cloudflare 1.1.1.1 → Google DoH fallback). |
| `GET /api/browser/download?url=` | Public | Proxied safe file download helper. |

---

## 6. Security & Privacy Architecture

- **No Hardcoded Secrets:** `GEMINI_API_KEY` stays strictly server-side in `process.env`.
- **Prompt-Injection Isolation:** Third-party webpage and PDF text is sanitized and wrapped inside `<UNTRUSTED_WEBPAGE_DATA>` tags in `browserAiService.ts` with mandatory non-execution guardrails and injection-marker detection.
- **Zero-Plaintext Password Vault:** Passwords are encrypted locally with PBKDF2-SHA256 (150k rounds) + AES-256-GCM before any ciphertext touches Firestore (`src/lib/browserVault.ts`).
- **Safe URL Validation:** Blocks `javascript:`, `data:`, `vbscript:`, and `file:` navigations in the omnibox and QR scanner; flags risky installer/executable extensions (`.exe`, `.msi`, `.apk`, `.bat`, `.ps1`, `.dmg`, etc.) in Downloads.
- **Explicit Consent for History:** Cloud history sync defaults to `false`; Incognito mode skips local/cloud history writes and clearly discloses that it does not hide your IP address from websites or ISPs.

---

## 7. Subscription Architecture (Transparent Quotas)

No misleading "unlimited AI" claims are used anywhere in the UI:
- **Free:** Core multi-tab browsing, tracker shield, vault, **25** AI requests/day.
- **Basic:** **150** AI requests/day + core AI modes.
- **Pro:** **500** AI requests/day + **Multi-Tab Comparison** & advanced research.
- **Ultimate (`enterprise`):** **5,000** AI requests/day + full suite.

Quotas are enforced server-side via `requireAiAccess` and `SUBSCRIPTION_PLANS`.

---

## 8. Complete Modular Folder Structure

```text
/src/components/
  WebBrowserWorkspace.tsx          # Thin wrapper keeping parent routes intact
  browser/
    types.ts                       # Shared types, engines, themes, URL sanitizers
    M2MBrowserShell.tsx            # Core browser shell (tabs, omnibox, split-screen, shortcuts)
    BrowserHomepage.tsx            # Customizable start page + Speed Dial + widgets
    BrowserInternalPages.tsx       # 7 views: Bookmarks, History, Downloads, Settings, Privacy, Profile/Vault, PDF
    BrowserAiDrawer.tsx            # 16-mode AI Sidebar + Save as Note + daily quota meter
    BrowserQrScannerModal.tsx      # Camera BarcodeDetector QR scanner + QR page share
    BrowserArchitectureModal.tsx   # Native vs web engine disclosure modal
    BrowserAdminPanel.tsx          # Admin dashboard controls (version, blocklist, telemetry)
/src/pages/
  M2MBrowserPortalPage.tsx         # Public marketing/SEO/downloads page with multilingual preview
/server/services/
  browserAiService.ts              # 16-mode Gemini AI assistant, safety-check, DoH resolver
/desktop-tauri/                    # Windows / macOS / Linux native shell (WebView2 / WKWebView / WebKitGTK)
/android-apk/                      # Android native Chromium WebView activity
/ios-app/                          # iOS / iPadOS native WKWebView SwiftUI view
```

---

## 9. Working Code Map (10 Dedicated Views)

1. **Browser Homepage:** `BrowserHomepage.tsx`
2. **Smart Address / Search Bar:** `M2MBrowserShell.tsx` (Omnibox + live suggestions + voice + QR)
3. **Tab Management:** `M2MBrowserShell.tsx` (Groups, Pin, Duplicate, Suspend/Wake, Recently Closed, Split-Screen, Crash Recovery)
4. **Bookmark Manager:** `BrowserInternalPages.tsx` (`kind === 'bookmarks'`)
5. **History Page:** `BrowserInternalPages.tsx` (`kind === 'history'`)
6. **Download Manager:** `BrowserInternalPages.tsx` (`kind === 'downloads'`)
7. **Settings Page:** `BrowserInternalPages.tsx` (`kind === 'settings'`)
8. **AI Assistant Sidebar:** `BrowserAiDrawer.tsx` (16 modes incl. `analyze` and `notes`)
9. **Privacy Dashboard:** `BrowserInternalPages.tsx` (`kind === 'privacy'`)
10. **Profile, Sync & Vault (+ Built-in PDF Viewer):** `BrowserInternalPages.tsx` (`kind === 'profile'` & `kind === 'pdf'`)

---

## 10. Testing Instructions

1. **Typecheck & Build:** Run `npm run lint` (`tsc --noEmit`) and `npm run build`.
2. **Backend Smoke Tests (against `http://127.0.0.1:3000`):**
   - `curl -s http://127.0.0.1:3000/api/health` → `200`
   - `curl -s "http://127.0.0.1:3000/api/browser/safety-check?url=https://example.com"` → `riskLevel: "safe"`
   - `curl -s "http://127.0.0.1:3000/api/browser/doh?host=example.com"` → DoH DNS records
   - `curl -s "http://127.0.0.1:3000/api/browser/search?q=openai&engine=google"` → Search payload
   - `curl -s -X POST http://127.0.0.1:3000/api/browser/ai-assist -H "Content-Type: application/json" -d '{"action":"summarize"}'` → `401` (auth required)
3. **UI Walkthrough:** Open `/m2m-browser` → switch SEO languages → Launch M2M Browser → test new tab, omnibox search, bookmark star, history, downloads warning (`.exe` test URL), privacy live URL scanner + DoH tester, vault create/unlock, PDF upload, Split-Screen (`Ctrl+\`), QR modal, and AI Sidebar (`Ctrl+Shift+A`).

---

## 11. Deployment Instructions

- **Web App:** Deploy via `npm run build` and start with `node server.ts` (AI Studio Publishing / Cloud Run). Ensure `GEMINI_API_KEY` is configured as a server-side secret.
- **Firestore Rules:** Deploy `/firestore.rules` after any schema update.
- **Desktop (Windows/macOS/Linux):** Build inside `/desktop-tauri` using Tauri CLI (`npm run tauri build`) — see `/desktop-tauri/BROWSER_BUILD.md`.
- **Android:** Open `/android-apk` in Android Studio and build signed APK/AAB — see `/android-apk/BUILD_APK.md`.
- **iOS:** Open `/ios-app` in Xcode on macOS and archive `.ipa` — see `/ios-app/BUILD_IOS.md`.

---

## 12. Beginner-Friendly Setup Guide

1. **Sign In & Verify Email:** Use your M2M AI account so optional bookmark, tab group, notes, and encrypted vault sync work across devices.
2. **Keep Secrets Safe:** Never put API keys in frontend `.env` files (`VITE_*`). Keep `GEMINI_API_KEY` strictly on the server.
3. **Try Every Feature Locally:** Open the Browser tool, create a bookmark, lock a test password inside **Sync & Vault** with a master passphrase (6+ characters), and test **Analyze** / **Notes** in the AI Sidebar.
4. **Stay Honest About Native Apps:** Share `/m2m-browser` to showcase the multi-engine roadmap and use `/desktop-tauri`, `/android-apk`, and `/ios-app` when publishing store installers.
