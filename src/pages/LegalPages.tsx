import { ArrowLeft } from 'lucide-react';
import type { AppRoute } from '../components/Navbar';

interface LegalPageProps {
  page: 'privacy' | 'terms' | 'publish';
  onNavigate: (route: AppRoute) => void;
}

export function LegalPage({ page, onNavigate }: LegalPageProps) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <button
        type="button"
        onClick={() => onNavigate({ view: 'home' })}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Home</span>
      </button>

      {page === 'privacy' && (
        <article className="space-y-5 text-sm text-[#525E7A] dark:text-[#A4ADC2] leading-relaxed">
          <h1 className="text-3xl font-bold text-[#101629] dark:text-white">
            M2M AI Privacy Policy
          </h1>
          <p className="text-xs text-[#525E7A] dark:text-[#A4ADC2]">Effective Date: December 4, 2026</p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-[#101629] dark:text-white">
              1. Information We Store
            </h2>
            <p>
              When you sign in to M2M AI, we store your account profile (user ID, verified email address, display name, subscription tier, and daily request counts) and the AI conversations you choose to create inside Cloud Firestore.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. Data Isolation & Security
            </h2>
            <p>
              Strict Firestore security rules isolate every user profile, conversation thread, message history, and usage log so only the authenticated owner (or authorized platform administrators) can access those records. Passwords are never stored in plain text.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              3. Server-Side AI Processing
            </h2>
            <p>
              All Gemini API calls execute exclusively on our Node.js backend server. API keys are kept strictly in server-side environment secrets and are never shipped to your browser.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              4. M2M Browser, Encrypted Vault &amp; Global Privacy (DPDP, GDPR &amp; CCPA)
            </h2>
            <p>
              The M2M Browser Encrypted Vault uses client-side PBKDF2-SHA256 key derivation and AES-256-GCM encryption so passwords and secrets never leave your device in plaintext. Incognito windows discard local session cookies and browsing history upon close, while optional DNS-over-HTTPS (DoH) queries use Cloudflare/Google resolvers without modifying IP routing—Incognito is not an IP-masking VPN or Tor anonymizer. Under India DPDP Act 2023, GDPR, and CCPA, you may export bookmarks/notes or delete all browser history, workspaces, and reading notes anytime inside M2M Browser Suite.
            </p>
          </section>
        </article>
      )}

      {page === 'terms' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            M2M AI Terms of Service
          </h1>
          <p className="text-xs text-slate-500">Effective Date: December 4, 2026</p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              1. Acceptable Use & Rate Limits
            </h2>
            <p>
              M2M AI enforces per-user daily quotas and sliding-window API rate limits to protect platform reliability. Automated scraping, credential sharing, or attempts to bypass usage quotas are prohibited.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. Subscription Plans & Billing
            </h2>
            <p>
              Free accounts include 25 daily AI requests. Pro and Enterprise plans expand daily quotas and priority throughput. Paid billing activates only after connecting live payment credentials.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              3. AI Output Accuracy
            </h2>
            <p>
              AI-generated text, code, and spreadsheet formulas should always be reviewed before production, legal, medical, or financial use.
            </p>
          </section>
        </article>
      )}

      {page === 'publish' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            How to Publish M2M AI Live
          </h1>
          <p>
            Follow these beginner-friendly steps to publish your M2M AI SaaS platform worldwide:
          </p>
          <ol className="list-decimal pl-5 space-y-3">
            <li>
              <strong>Verify Secrets:</strong> Ensure <code className="font-mono">GEMINI_API_KEY</code> is set in Settings &gt; Secrets (never commit API keys to Git).
            </li>
            <li>
              <strong>Add Your Domain to Firebase Auth:</strong> Open the Firebase Console for project <code className="font-mono">inlaid-chord-zdrm3</code> &gt; Authentication &gt; Settings &gt; Authorized domains, and add your custom or Cloud Run domain.
            </li>
            <li>
              <strong>Optional Live Payments:</strong> Add <code className="font-mono">STRIPE_SECRET_KEY</code> and <code className="font-mono">STRIPE_WEBHOOK_SECRET</code> in server environment secrets when ready to accept cards.
            </li>
            <li>
              <strong>Build &amp; Deploy:</strong> Run <code className="font-mono">npm run build</code> and start with <code className="font-mono">npm start</code> (or click Publish / Share in AI Studio).
            </li>
            <li>
              <strong>Standalone Android APK (<code className="font-mono">/android-apk</code>):</strong> The full Kotlin + Gradle Android Studio project sits outside in <code className="font-mono">/android-apk</code> inside the Code section. Push it to GitHub Actions to compile <code className="font-mono">app-debug.apk</code> or install directly in Chrome via <strong>Add to Home screen / Install app</strong> for standalone no-browser launch.
            </li>
          </ol>
        </article>
      )}
    </div>
  );
}
