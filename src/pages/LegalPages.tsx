import { ArrowLeft } from 'lucide-react';
import type { AppRoute } from '../components/Navbar';

interface LegalPageProps {
  page: 'privacy' | 'terms' | 'refund' | 'cancellation' | 'about' | 'contact' | 'publish';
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
              2. Data Isolation &amp; Security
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
              All AI API calls execute exclusively on our Node.js backend server. API keys are kept strictly in server-side environment secrets and are never shipped to your browser.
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
              1. Acceptable Use &amp; Rate Limits
            </h2>
            <p>
              M2M AI enforces per-user daily quotas and sliding-window API rate limits to protect platform reliability. Automated scraping, credential sharing, or attempts to bypass usage quotas are prohibited.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. Subscription Plans &amp; Billing
            </h2>
            <p>
              Free accounts include 25 daily AI requests. Basic (₹199/mo), Pro (₹499/mo), and Ultimate (₹999/mo) expand daily quotas and priority throughput. Paid billing activates only after server-verified Razorpay or Stripe confirmation, or administrator verification of manual transfers.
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

      {page === 'refund' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Refund Policy
          </h1>
          <p className="text-xs text-slate-500">Effective Date: December 22, 2026</p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              1. Monthly &amp; Yearly Subscriptions
            </h2>
            <p>
              If you were charged in error, experienced a duplicate payment, or encountered a verified technical outage that prevented service access, contact our support team within 7 days of the billing date with your invoice number (<code className="font-mono">M2M-INV-...</code>) or Razorpay payment ID. Approved refunds are processed back to the original payment method within 5–7 business days.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. AI Credit Packs &amp; Promotional Trials
            </h2>
            <p>
              Unused prepaid AI credit packs purchased within the last 7 days may be refunded upon request if zero credits from that pack have been consumed. Discounted promotional starter trials (including the ₹29 30-day starter offer) and partially consumed credit packs are non-refundable.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              3. How to Request a Refund
            </h2>
            <p>
              Email <a className="font-semibold text-[#8055F7] dark:text-[#16C7DF] underline" href="mailto:mikkysingh991793@gmail.com">mikkysingh991793@gmail.com</a> or visit our Contact page with your registered email, invoice number, and reason for the refund request.
            </p>
          </section>
        </article>
      )}

      {page === 'cancellation' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Cancellation Policy
          </h1>
          <p className="text-xs text-slate-500">Effective Date: December 22, 2026</p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              1. Cancel Anytime
            </h2>
            <p>
              You may cancel your M2M AI Basic, Pro, or Ultimate subscription at any time directly from the <strong>Plans &amp; Billing</strong> page or by contacting support. There are no cancellation fees or lock-in contracts.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              2. What Happens After Cancellation
            </h2>
            <p>
              For recurring Razorpay subscriptions, cancellation stops future renewal charges at the end of your current billing cycle. Your account smoothly reverts to the Starter Free plan (25 requests/day), and any unused prepaid AI credits remain available in your wallet.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              3. Pausing Autopay
            </h2>
            <p>
              Prefer a short break? Use the Pause Autopay toggle inside Plans &amp; Billing to suspend automatic renewals while keeping your history and saved workspaces intact.
            </p>
          </section>
        </article>
      )}

      {page === 'about' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            About M2M AI
          </h1>
          <p>
            M2M AI brings together intelligent chat, writing, coding, image &amp; video creation, PDF &amp; spreadsheet studios, accounting automation, learning workspaces, games, and the privacy-first M2M Browser inside one unified platform.
          </p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Our Mission
            </h2>
            <p>
              Instead of juggling a dozen costly subscriptions, M2M AI gives students, creators, small businesses, and developers a single fast workspace with transparent INR and USD pricing, daily quotas, prepaid credit flexibility, and server-side security.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Built for Trust &amp; Reliability
            </h2>
            <p>
              All AI requests and payment verifications execute on secured backend endpoints with role-based permissions, strict database isolation, and GST-ready invoice tracking.
            </p>
          </section>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'billing' })}
              className="px-4 py-2 rounded-lg m2m-gradient-primary text-white text-xs font-semibold"
            >
              Explore Plans &amp; Credits
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'contact' })}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Contact Our Team
            </button>
          </div>
        </article>
      )}

      {page === 'contact' && (
        <article className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Contact &amp; Support
          </h1>
          <p>
            Need help with your subscription, GST invoice, API access, or a custom Enterprise plan? Reach us using any option below.
          </p>
          <div className="grid sm:grid-cols-2 gap-4 pt-1">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Email Support</h2>
              <p className="text-xs text-slate-500">Billing, refunds, partnerships &amp; technical help</p>
              <a
                href="mailto:mikkysingh991793@gmail.com"
                className="inline-block text-sm font-semibold text-[#8055F7] dark:text-[#16C7DF] hover:underline"
              >
                mikkysingh991793@gmail.com
              </a>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Response Window</h2>
              <p className="text-xs text-slate-500">Monday – Saturday, 10:00 AM – 7:00 PM IST</p>
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Typical reply within 24 hours
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Tip: You can also use the floating <strong>Support &amp; Bookings</strong> assistant in the bottom-right corner to ask questions or schedule a guided demo immediately, or send a direct message using the Contact form on the homepage.
          </p>
          <button
            type="button"
            onClick={() => {
              onNavigate({ view: 'home' });
              setTimeout(() => {
                document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }}
            className="px-4 py-2 rounded-lg m2m-gradient-primary text-white text-xs font-semibold"
          >
            Go to Contact Form
          </button>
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
              <strong>Configure Live Razorpay (Test Mode First):</strong> Add <code className="font-mono">RAZORPAY_KEY_ID</code>, <code className="font-mono">RAZORPAY_KEY_SECRET</code>, <code className="font-mono">RAZORPAY_WEBHOOK_SECRET</code>, and your Razorpay plan IDs in server environment secrets. Optional Stripe card keys can also be configured.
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
