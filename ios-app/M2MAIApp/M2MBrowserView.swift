import SwiftUI
import WebKit
import LocalAuthentication

/// Apple App Store policy-compliant WebKit browser for iOS and iPadOS.
/// Uses native WKWebView, WKContentRuleListStore tracker blocking,
/// LocalAuthentication FaceID/TouchID privacy lock, and Desktop User-Agent mode.
struct M2MBrowserView: View {
    struct TabItem: Identifiable {
        let id = UUID()
        var title: String
        var url: URL
    }

    @State private var tabs: [TabItem] = [
        TabItem(title: "M2M Browser", url: URL(string: "https://m2mai.online/?tool=browser")!)
    ]
    @State private var selectedTabId: UUID?
    @State private var addressText: String = "https://m2mai.online/?tool=browser"
    @State private var desktopMode: Bool = false
    @State private var isLocked: Bool = false
    @State private var trackerBlockingEnabled: Bool = true
    @State private var showShareSheet: Bool = false

    private var activeTab: TabItem {
        tabs.first(where: { $0.id == selectedTabId }) ?? tabs[0]
    }

    var body: some View {
        VStack(spacing: 0) {
            if isLocked {
                VStack(spacing: 14) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 44))
                        .foregroundColor(.cyan)
                    Text("M2M Browser Locked")
                        .font(.headline)
                    Button("Unlock with Face ID / Touch ID") {
                        authenticateBiometrics()
                    }
                    .buttonStyle(.borderedProminent)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(red: 0.06, green: 0.09, blue: 0.16))
            } else {
                topBar
                tabStrip
                M2MWKWebViewRepresentable(
                    url: activeTab.url,
                    desktopMode: desktopMode,
                    trackerBlockingEnabled: trackerBlockingEnabled,
                    onURLChange: { updatedURL in
                        addressText = updatedURL.absoluteString
                        if let idx = tabs.firstIndex(where: { $0.id == activeTab.id }) {
                            tabs[idx].url = updatedURL
                        }
                    },
                    onTitleChange: { updatedTitle in
                        if let idx = tabs.firstIndex(where: { $0.id == activeTab.id }) {
                            tabs[idx].title = updatedTitle.isEmpty ? "M2M Browser" : updatedTitle
                        }
                    }
                )
            }
        }
        .onAppear {
            if selectedTabId == nil {
                selectedTabId = tabs.first?.id
            }
        }
        .sheet(isPresented: $showShareSheet) {
            ActivityViewController(activityItems: [activeTab.url])
        }
    }

    private var topBar: some View {
        HStack(spacing: 8) {
            TextField("Search or enter website URL", text: $addressText, onCommit: navigateAddress)
                .textFieldStyle(.roundedBorder)
                .autocapitalization(.none)
                .disableAutocorrection(true)

            Button(desktopMode ? "PC" : "Mob") {
                desktopMode.toggle()
            }
            .font(.caption.bold())

            Button(action: { trackerBlockingEnabled.toggle() }) {
                Image(systemName: trackerBlockingEnabled ? "shield.lefthalf.filled" : "shield")
            }

            Button(action: { showShareSheet = true }) {
                Image(systemName: "square.and.arrow.up")
            }

            Button(action: { isLocked = true }) {
                Image(systemName: "lock.fill")
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(Color(red: 0.06, green: 0.09, blue: 0.16))
        .foregroundColor(.white)
    }

    private var tabStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(tabs) { tab in
                    Button(action: {
                        selectedTabId = tab.id
                        addressText = tab.url.absoluteString
                    }) {
                        Text(tab.title)
                            .lineLimit(1)
                            .font(.caption)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(tab.id == activeTab.id ? Color.blue : Color.gray.opacity(0.25))
                            .foregroundColor(.white)
                            .cornerRadius(8)
                    }
                }
                Button(action: {
                    let next = TabItem(title: "New Tab", url: URL(string: "https://m2mai.online/?tool=browser")!)
                    tabs.append(next)
                    selectedTabId = next.id
                    addressText = next.url.absoluteString
                }) {
                    Image(systemName: "plus.circle.fill")
                        .foregroundColor(.cyan)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
        }
        .background(Color.black.opacity(0.85))
    }

    private func navigateAddress() {
        let trimmed = addressText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let finalString: String
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            finalString = trimmed
        } else if trimmed.contains(".") && !trimmed.contains(" ") {
            finalString = "https://\(trimmed)"
        } else {
            let q = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? trimmed
            finalString = "https://www.google.com/search?q=\(q)"
        }
        if let url = URL(string: finalString),
           let idx = tabs.firstIndex(where: { $0.id == activeTab.id }) {
            tabs[idx].url = url
        }
    }

    private func authenticateBiometrics() {
        let context = LAContext()
        var error: NSError?
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) {
            context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Unlock M2M Browser") { success, _ in
                DispatchQueue.main.async {
                    if success { isLocked = false }
                }
            }
        } else {
            isLocked = false
        }
    }
}

private struct M2MWKWebViewRepresentable: UIViewRepresentable {
    let url: URL
    let desktopMode: Bool
    let trackerBlockingEnabled: Bool
    let onURLChange: (URL) -> Void
    let onTitleChange: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        applyContentRules(to: webView.configuration.userContentController)
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        if desktopMode {
            webView.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
        } else {
            webView.customUserAgent = nil
        }
        if webView.url != url {
            webView.load(URLRequest(url: url))
        }
    }

    private func applyContentRules(to ucc: WKUserContentController) {
        guard trackerBlockingEnabled else {
            ucc.removeAllContentRuleLists()
            return
        }
        let rules = """
        [
          {
            "trigger": { "url-filter": ".*(doubleclick\\.net|googlesyndication\\.com|google-analytics\\.com).*" },
            "action": { "type": "block" }
          }
        ]
        """
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "m2m-tracker-shield",
            encodedContentRuleList: rules
        ) { list, _ in
            if let list = list {
                DispatchQueue.main.async {
                    ucc.add(list)
                }
            }
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let parent: M2MWKWebViewRepresentable
        init(_ parent: M2MWKWebViewRepresentable) { self.parent = parent }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            if let current = webView.url { parent.onURLChange(current) }
            if let title = webView.title { parent.onTitleChange(title) }
        }
    }
}

private struct ActivityViewController: UIViewControllerRepresentable {
    let activityItems: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
