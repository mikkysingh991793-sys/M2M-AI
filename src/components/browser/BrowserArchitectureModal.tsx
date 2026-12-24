import React from 'react';
import {
  Cpu,
  Download,
  KeyRound,
  Monitor,
  Puzzle,
  Shield,
  Smartphone,
  X,
} from 'lucide-react';

interface BrowserArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function BrowserArchitectureModal({ isOpen, onClose }: BrowserArchitectureModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[86vh] rounded-2xl border border-slate-700 bg-[#141720] text-slate-100 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-sm font-bold">M2M Browser Engine &amp; Native App Architecture</h3>
              <p className="text-[11px] text-slate-400">
                Web runtime capabilities vs Native Android (Kotlin WebView) &amp; Windows Desktop upgrades
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close architecture guide"
            className="p-1.5 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs leading-relaxed">
          <div className="p-3.5 rounded-xl border border-blue-800/50 bg-blue-950/30 space-y-1.5">
            <p className="font-bold text-blue-300">How Web M2M Browser Works</p>
            <p className="text-slate-300">
              In a web app, browsers strictly enforce <code className="text-blue-200">X-Frame-Options</code> and Content Security Policy (<code className="text-blue-200">frame-ancestors</code>). M2M Browser does not pretend a standard <code className="text-blue-200">&lt;iframe&gt;</code> is a full browser engine: it uses an isolated SSRF-hardened web proxy, Reader Text Mode, and instant <strong>Open in New Tab</strong> handoff whenever a site (such as Microsoft login or banking sites) forbids embedding.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 space-y-2">
              <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                <span>Android App (Kotlin + WebView)</span>
              </p>
              <ul className="space-y-1 text-slate-300 list-disc pl-4">
                <li>Native <code className="text-slate-200">android.webkit.WebView</code> without iframe CSP frame-ancestors restrictions</li>
                <li>Foreground/background media &amp; download service queue</li>
                <li>System BiometricPrompt &amp; Android Keystore autofill</li>
                <li>Custom URL intent routing &amp; deep links</li>
              </ul>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/70 space-y-2">
              <p className="font-bold text-sky-400 flex items-center gap-1.5">
                <Monitor className="w-4 h-4" />
                <span>Windows Desktop (WebView2 / Electron)</span>
              </p>
              <ul className="space-y-1 text-slate-300 list-disc pl-4">
                <li>Chromium process isolation without web frame restrictions</li>
                <li>Full Manifest V3 browser extension host APIs</li>
                <li>OS DPAPI / Credential Manager password vault</li>
                <li>Multi-threaded pause/resume file download manager</li>
              </ul>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 space-y-2">
            <p className="font-bold text-slate-200">Features Requiring Native Runtime vs Web</p>
            <div className="grid sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div className="flex items-start gap-2">
                <Puzzle className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                <span><strong>Extensions:</strong> Requires native Chromium/WebView2 extension host.</span>
              </div>
              <div className="flex items-start gap-2">
                <Download className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span><strong>Pause/Resume Downloads:</strong> Requires native OS disk/background service.</span>
              </div>
              <div className="flex items-start gap-2">
                <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Password Manager:</strong> Requires OS keystore encryption &amp; native autofill.</span>
              </div>
              <div className="flex items-start gap-2">
                <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong>Network Adblock:</strong> Web blocks trackers in proxied HTML; native blocks all subrequests.</span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-indigo-700/40 bg-indigo-950/25 space-y-1.5">
            <p className="font-bold text-indigo-300">Free DNS-over-HTTPS (DoH) Layer Scope</p>
            <p className="text-slate-300 text-[11px]">
              Official zero-cost resolvers supported: <strong>Cloudflare</strong> (<code className="text-indigo-200">cloudflare-dns.com</code>), <strong>Google Public DNS</strong> (<code className="text-indigo-200">dns.google</code>), and <strong>Quad9</strong> (<code className="text-indigo-200">dns.quad9.net</code>) plus validated HTTPS custom endpoints. Security-filtering (Quad9) and non-filtering resolvers are never mixed as uncontrolled fallbacks. Web apps cannot override global device DNS; full OS/engine-level DoH runs in native Desktop (Chromium/WebView2 flags) and Android (Private DNS / WebView).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
