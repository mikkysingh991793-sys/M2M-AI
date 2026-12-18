# M2M AI — Standalone iOS App Project (iPhone & iPad)

- **Bundle ID**: `com.m2mai.app`
- **Live Cloud URL**: `https://m2m-ai.ai.studio`

This folder is placed directly in the **Code** section (`ios-app/`) so you can build or download the standalone Swift/SwiftUI iOS wrapper cleanly.

## Option 1: Instant iPhone / iPad Testing (Zero Build Required)
1. Open `https://m2m-ai.ai.studio` in **Safari** on your iPhone or iPad.
2. Tap the **Share** button (square with arrow pointing up) -> **Add to Home Screen**.
3. Open **M2M AI** from your Home Screen — it runs full-screen without Safari toolbars.

## Option 2: Compile `M2MAI-unsigned.ipa` Free via GitHub Actions (`macos-latest`)
1. Upload the `ios-app` folder to a GitHub repository.
2. Open the **Actions** tab on GitHub -> click **Build iOS IPA** -> **Run workflow**.
3. Download `m2m-ai-ios-ipa` containing `M2MAI-unsigned.ipa`.
4. Install on your iPhone with **AltStore**, **Sideloadly**, or sign in **Xcode** with an Apple Developer account for TestFlight / App Store distribution.

## Option 3: Open Locally in Xcode on a Mac
1. Install XcodeGen (`brew install xcodegen`) inside `ios-app/` and run `xcodegen generate`.
2. Open `M2MAI.xcodeproj` in Xcode, select your Team under **Signing & Capabilities**, and press **Run** (`Cmd+R`) on your connected iPhone.

## M2M Browser Native iOS/iPadOS Module (`M2MBrowserView.swift`)
Per Apple App Store Review Guidelines (Section 2.5.6), iOS browsers use Apple's native **WebKit (`WKWebView`)** engine:
- `M2MAIApp/M2MBrowserView.swift` provides native multi-tab `WKWebView` browsing, swipe back/forward gestures, Desktop Safari UA switching, Picture-in-Picture video support, `WKContentRuleListStore` ad/tracker blocking, native Share Sheet, and `LocalAuthentication` Face ID / Touch ID privacy locking.

