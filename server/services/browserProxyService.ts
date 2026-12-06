import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { assertSafePublicHttpUrl } from './webBrowserService.ts';

export type BrowserUserAgentMode = 'mobile' | 'desktop';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  expiresAt: number | null;
}

interface BrowserProxySession {
  id: string;
  isIncognito: boolean;
  uaMode: BrowserUserAgentMode;
  cookies: Map<string, StoredCookie>;
  createdAt: number;
  lastUsedAt: number;
}

const SESSION_SECRET =
  process.env.BROWSER_PROXY_SECRET && process.env.BROWSER_PROXY_SECRET.trim().length >= 16
    ? process.env.BROWSER_PROXY_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const sessions = new Map<string, BrowserProxySession>();
const MAX_SESSIONS = 200;
const MAX_COOKIES_PER_SESSION = 250;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_PROXY_RESPONSE_BYTES = 8 * 1024 * 1024;

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function signSessionId(sessionId: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(sessionId)
    .digest('hex')
    .slice(0, 32);
}

export function verifySessionSignature(sessionId: string, sig: string): boolean {
  if (!sessionId || !sig || !/^[a-f0-9]{16,64}$/i.test(sessionId) || !/^[a-f0-9]{32}$/i.test(sig)) {
    return false;
  }
  const expected = signSessionId(sessionId);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(sig, 'utf8'));
  } catch {
    return false;
  }
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [id, sess] of sessions.entries()) {
    if (now - sess.lastUsedAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = Array.from(sessions.values()).sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    while (sessions.size >= MAX_SESSIONS && oldest.length > 0) {
      const target = oldest.shift();
      if (target) sessions.delete(target.id);
    }
  }
}

export function createBrowserProxySession(
  isIncognito: boolean,
  uaMode: BrowserUserAgentMode = 'mobile'
): { sessionId: string; sig: string; isIncognito: boolean; uaMode: BrowserUserAgentMode } {
  pruneExpiredSessions();
  const id = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  sessions.set(id, {
    id,
    isIncognito,
    uaMode,
    cookies: new Map(),
    createdAt: now,
    lastUsedAt: now,
  });
  return {
    sessionId: id,
    sig: signSessionId(id),
    isIncognito,
    uaMode,
  };
}

export function updateBrowserProxySessionUa(
  sessionId: string,
  sig: string,
  uaMode: BrowserUserAgentMode
): boolean {
  if (!verifySessionSignature(sessionId, sig)) return false;
  const sess = sessions.get(sessionId);
  if (!sess) return false;
  sess.uaMode = uaMode;
  sess.lastUsedAt = Date.now();
  return true;
}

export function destroyBrowserProxySession(sessionId: string, sig: string): boolean {
  if (!verifySessionSignature(sessionId, sig)) return false;
  const existed = sessions.delete(sessionId);
  return existed;
}

function getOrValidateSession(sessionId: string, sig: string): BrowserProxySession | null {
  if (!verifySessionSignature(sessionId, sig)) return null;
  const sess = sessions.get(sessionId);
  if (!sess) return null;
  sess.lastUsedAt = Date.now();
  return sess;
}

function domainMatches(hostname: string, cookieDomain: string, hostOnly: boolean): boolean {
  const host = hostname.toLowerCase();
  const dom = cookieDomain.toLowerCase();
  if (hostOnly) return host === dom;
  return host === dom || host.endsWith(`.${dom}`);
}

function pathMatches(reqPath: string, cookiePath: string): boolean {
  if (reqPath === cookiePath) return true;
  if (reqPath.startsWith(cookiePath)) {
    if (cookiePath.endsWith('/')) return true;
    return reqPath[cookiePath.length] === '/';
  }
  return false;
}

function isReasonableCookieDomain(requestHost: string, attrDomain: string): boolean {
  const cleanReq = requestHost.toLowerCase();
  const cleanAttr = attrDomain.toLowerCase().replace(/^\.+/, '');
  if (!cleanAttr || !cleanAttr.includes('.')) return false;
  return cleanReq === cleanAttr || cleanReq.endsWith(`.${cleanAttr}`);
}

function parseAndStoreSetCookies(
  sess: BrowserProxySession,
  targetUrl: URL,
  setCookieHeaders: string[]
): void {
  const now = Date.now();
  const reqHost = targetUrl.hostname.toLowerCase();
  const defaultPath = targetUrl.pathname.endsWith('/')
    ? targetUrl.pathname
    : targetUrl.pathname.slice(0, targetUrl.pathname.lastIndexOf('/') + 1) || '/';

  for (const rawCookie of setCookieHeaders) {
    const parts = rawCookie.split(';').map((p) => p.trim());
    const nameVal = parts.shift();
    if (!nameVal) continue;
    const eqIdx = nameVal.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = nameVal.slice(0, eqIdx).trim();
    const value = nameVal.slice(eqIdx + 1).trim();
    if (!name) continue;

    let domain = reqHost;
    let hostOnly = true;
    let cookiePath = defaultPath;
    let secure = false;
    let httpOnly = false;
    let expiresAt: number | null = null;

    for (const attr of parts) {
      const attrEq = attr.indexOf('=');
      const attrKey = (attrEq >= 0 ? attr.slice(0, attrEq) : attr).trim().toLowerCase();
      const attrVal = attrEq >= 0 ? attr.slice(attrEq + 1).trim() : '';

      if (attrKey === 'domain' && attrVal) {
        if (isReasonableCookieDomain(reqHost, attrVal)) {
          domain = attrVal.toLowerCase().replace(/^\.+/, '');
          hostOnly = false;
        } else {
          domain = '';
        }
      } else if (attrKey === 'path' && attrVal.startsWith('/')) {
        cookiePath = attrVal;
      } else if (attrKey === 'secure') {
        secure = true;
      } else if (attrKey === 'httponly') {
        httpOnly = true;
      } else if (attrKey === 'max-age' && attrVal !== '') {
        const secs = Number(attrVal);
        if (Number.isFinite(secs)) {
          expiresAt = secs <= 0 ? 0 : now + secs * 1000;
        }
      } else if (attrKey === 'expires' && attrVal && expiresAt === null) {
        const parsedTime = Date.parse(attrVal);
        if (Number.isFinite(parsedTime)) {
          expiresAt = parsedTime;
        }
      }
    }

    if (!domain) continue;
    const key = `${domain}|${cookiePath}|${name}`;

    if (expiresAt !== null && expiresAt <= now) {
      sess.cookies.delete(key);
      continue;
    }

    if (sess.cookies.size >= MAX_COOKIES_PER_SESSION && !sess.cookies.has(key)) {
      const firstKey = sess.cookies.keys().next().value;
      if (firstKey) sess.cookies.delete(firstKey);
    }

    sess.cookies.set(key, {
      name,
      value,
      domain,
      hostOnly,
      path: cookiePath,
      secure,
      httpOnly,
      expiresAt,
    });
  }
}

function buildCookieHeader(sess: BrowserProxySession, targetUrl: URL): {
  header: string;
  nonHttpOnlyPairs: Array<[string, string]>;
} {
  const now = Date.now();
  const matched: StoredCookie[] = [];
  const isHttps = targetUrl.protocol === 'https:';

  for (const [key, cookie] of sess.cookies.entries()) {
    if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
      sess.cookies.delete(key);
      continue;
    }
    if (cookie.secure && !isHttps) continue;
    if (!domainMatches(targetUrl.hostname, cookie.domain, cookie.hostOnly)) continue;
    if (!pathMatches(targetUrl.pathname || '/', cookie.path)) continue;
    matched.push(cookie);
  }

  matched.sort((a, b) => b.path.length - a.path.length);

  return {
    header: matched.map((c) => `${c.name}=${c.value}`).join('; '),
    nonHttpOnlyPairs: matched.filter((c) => !c.httpOnly).map((c) => [c.name, c.value]),
  };
}

function getSetCookiesFromHeaders(headers: Headers): string[] {
  const maybeGetSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof maybeGetSetCookie === 'function') {
    return maybeGetSetCookie.call(headers);
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function buildProxyUrl(sessionId: string, sig: string, targetUrl: string): string {
  return `/api/browser/p?ctx=${encodeURIComponent(sessionId)}&sig=${encodeURIComponent(sig)}&u=${encodeURIComponent(targetUrl)}`;
}

function tryResolveHttpUrl(rawRef: string, baseUrl: string): string | null {
  const trimmed = rawRef.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    /^(?:javascript|data|blob|mailto|tel|sms|about|vbscript):/i.test(trimmed)
  ) {
    return null;
  }
  if (trimmed.startsWith('/api/browser/p?')) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function rewriteCssText(css: string, baseUrl: string, sessionId: string, sig: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, ref) => {
    const abs = tryResolveHttpUrl(ref, baseUrl);
    if (!abs) return full;
    const proxied = buildProxyUrl(sessionId, sig, abs);
    return `url(${quote || '"'}${proxied}${quote || '"'})`;
  });
}

function rewriteSrcset(value: string, baseUrl: string, sessionId: string, sig: string): string {
  return value
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return entry;
      const spaceIdx = trimmed.search(/\s/);
      const urlPart = spaceIdx >= 0 ? trimmed.slice(0, spaceIdx) : trimmed;
      const descriptor = spaceIdx >= 0 ? trimmed.slice(spaceIdx) : '';
      const abs = tryResolveHttpUrl(urlPart, baseUrl);
      if (!abs) return entry;
      return `${buildProxyUrl(sessionId, sig, abs)}${descriptor}`;
    })
    .join(', ');
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildRuntimeShimScript(params: {
  sessionId: string;
  sig: string;
  finalUrl: string;
  nonHttpOnlyCookies: Array<[string, string]>;
}): string {
  const cfg = safeInlineJson({
    ctx: params.sessionId,
    sig: params.sig,
    baseUrl: params.finalUrl,
    cookies: params.nonHttpOnlyCookies,
  });

  return `<script data-m2m-shim="1">
(function(){
  var CFG = ${cfg};
  var BASE_URL = CFG.baseUrl;
  var PROXY_BASE = "/api/browser/p?ctx=" + encodeURIComponent(CFG.ctx) + "&sig=" + encodeURIComponent(CFG.sig) + "&u=";

  function toAbs(raw) {
    if (typeof raw !== "string") return "";
    var t = raw.trim();
    if (!t || t.charAt(0) === "#" || /^(?:javascript|data|blob|mailto|tel|sms|about|vbscript):/i.test(t)) return "";
    if (t.indexOf("/api/browser/p?") === 0) return "";
    try {
      var u = new URL(t, BASE_URL);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      return u.toString();
    } catch (e) {
      return "";
    }
  }

  function toProxy(raw) {
    if (typeof raw !== "string") return raw;
    if (raw.indexOf("/api/browser/p?") === 0 || raw.indexOf(location.origin + "/api/browser/p?") === 0) {
      return raw;
    }
    var abs = toAbs(raw);
    if (!abs) return raw;
    return PROXY_BASE + encodeURIComponent(abs);
  }

  function notifyParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(Object.assign({ __m2mBrowser: true }, payload), "*");
      }
    } catch (e) {}
  }

  // Safe in-memory Storage polyfill so opaque sandbox iframes never crash on SecurityError
  function createMemStorage() {
    var store = Object.create(null);
    return {
      get length() { return Object.keys(store).length; },
      key: function(i) { return Object.keys(store)[i] || null; },
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, String(k)) ? store[String(k)] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[String(k)]; },
      clear: function() { store = Object.create(null); }
    };
  }
  try {
    var testLs = window.localStorage;
    testLs.setItem("__m2m_test", "1");
    testLs.removeItem("__m2m_test");
  } catch (e) {
    try { Object.defineProperty(window, "localStorage", { value: createMemStorage(), configurable: true }); } catch (_) {}
    try { Object.defineProperty(window, "sessionStorage", { value: createMemStorage(), configurable: true }); } catch (_) {}
  }

  // Safe document.cookie polyfill seeded with non-HttpOnly cookies from server jar
  try {
    var _ckCheck = document.cookie;
    void _ckCheck;
  } catch (e) {}
  try {
    var cookieMap = Object.create(null);
    if (Array.isArray(CFG.cookies)) {
      CFG.cookies.forEach(function(pair) {
        if (pair && pair[0]) cookieMap[pair[0]] = pair[1] || "";
      });
    }
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get: function() {
        return Object.keys(cookieMap).map(function(k) { return k + "=" + cookieMap[k]; }).join("; ");
      },
      set: function(str) {
        var first = String(str || "").split(";")[0];
        var idx = first.indexOf("=");
        if (idx > 0) {
          cookieMap[first.slice(0, idx).trim()] = first.slice(idx + 1).trim();
        }
      }
    });
  } catch (e) {}

  // Patch fetch
  if (typeof window.fetch === "function") {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        if (typeof input === "string") {
          return origFetch(toProxy(input), init);
        }
        if (input && typeof input === "object" && typeof input.url === "string") {
          var rewritten = toProxy(input.url);
          if (rewritten !== input.url) {
            var nextReq = new Request(rewritten, input);
            return origFetch(nextReq, init);
          }
        }
      } catch (e) {}
      return origFetch(input, init);
    };
  }

  // Patch XMLHttpRequest
  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    var origOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === "string") {
        args[1] = toProxy(url);
      }
      return origOpen.apply(this, args);
    };
  }

  // Patch sendBeacon
  if (navigator && typeof navigator.sendBeacon === "function") {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data) {
      try { return origBeacon(toProxy(url), data); } catch (e) { return true; }
    };
  }

  // Safe History API wrapper
  if (window.history) {
    var origPush = window.history.pushState;
    var origReplace = window.history.replaceState;
    function safeHistoryUpdate(state, title, url, isPush) {
      try {
        if (typeof url === "string" && url.trim()) {
          var abs = toAbs(url);
          if (abs) {
            BASE_URL = abs;
            notifyParent({ type: "nav", url: abs, title: document.title || "" });
          }
        }
      } catch (e) {}
      try {
        return (isPush ? origPush : origReplace).call(window.history, state, title, undefined);
      } catch (e) {}
    }
    window.history.pushState = function(s, t, u) { return safeHistoryUpdate(s, t, u, true); };
    window.history.replaceState = function(s, t, u) { return safeHistoryUpdate(s, t, u, false); };
  }

  // Intercept window.open so links open cleanly as new in-app browser tabs
  window.open = function(url) {
    var abs = toAbs(String(url || ""));
    if (abs) notifyParent({ type: "open_tab", url: abs });
    return null;
  };

  // Intercept dynamic DOM src/href/action updates
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    var lower = String(name || "").toLowerCase();
    if ((lower === "src" || lower === "href" || lower === "action" || lower === "poster") && typeof value === "string") {
      return origSetAttr.call(this, name, toProxy(value));
    }
    if (lower === "target" && (value === "_top" || value === "_parent")) {
      return origSetAttr.call(this, name, "_self");
    }
    return origSetAttr.call(this, name, value);
  };

  function patchUrlProp(Ctor, prop) {
    if (!Ctor || !Ctor.prototype) return;
    var desc = Object.getOwnPropertyDescriptor(Ctor.prototype, prop);
    if (!desc || !desc.set || !desc.get) return;
    Object.defineProperty(Ctor.prototype, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function(val) {
        return desc.set.call(this, typeof val === "string" ? toProxy(val) : val);
      }
    });
  }
  patchUrlProp(window.HTMLScriptElement, "src");
  patchUrlProp(window.HTMLImageElement, "src");
  patchUrlProp(window.HTMLIFrameElement, "src");
  patchUrlProp(window.HTMLMediaElement, "src");
  patchUrlProp(window.HTMLLinkElement, "href");
  patchUrlProp(window.HTMLAnchorElement, "href");
  patchUrlProp(window.HTMLFormElement, "action");

  // Capture link clicks & form submits as safety net
  document.addEventListener("click", function(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!el) return;
    var rawHref = el.getAttribute("href") || "";
    if (!rawHref || rawHref.charAt(0) === "#") return;
    if (rawHref.indexOf("/api/browser/p?") === 0) {
      if (el.getAttribute("target") === "_blank") {
        ev.preventDefault();
        try {
          var u = new URL(rawHref, location.origin).searchParams.get("u");
          if (u) notifyParent({ type: "open_tab", url: u });
        } catch (_) {}
      }
      return;
    }
    var proxied = toProxy(rawHref);
    if (proxied !== rawHref) {
      el.setAttribute("href", proxied);
    }
  }, true);

  // Sync page load & title updates back to M2M Browser toolbar
  notifyParent({ type: "loaded", url: BASE_URL, title: document.title || "" });
  window.addEventListener("DOMContentLoaded", function() {
    notifyParent({ type: "loaded", url: BASE_URL, title: document.title || "" });
    try {
      var titleEl = document.querySelector("title");
      if (titleEl && window.MutationObserver) {
        new MutationObserver(function() {
          notifyParent({ type: "title", url: BASE_URL, title: document.title || "" });
        }).observe(titleEl, { childList: true, characterData: true, subtree: true });
      }
    } catch (_) {}
  });
})();
</script>`;
}

function rewriteHtmlDocument(params: {
  html: string;
  finalUrl: string;
  sessionId: string;
  sig: string;
  nonHttpOnlyCookies: Array<[string, string]>;
}): string {
  const { finalUrl, sessionId, sig, nonHttpOnlyCookies } = params;
  let out = params.html;

  // Remove frame-blocking meta tags & existing <base> tags
  out = out
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?\s*(?:content-security-policy|x-frame-options)\s*["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '');

  // Rewrite src / href / action / poster attributes
  out = out.replace(
    /(<(?:a|area|link|script|img|iframe|video|audio|source|track|embed|form)\b[^>]*?\s)(href|src|action|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
    (full, prefix, attrName, dq, sq, bare) => {
      const val = dq ?? sq ?? bare ?? '';
      const abs = tryResolveHttpUrl(val, finalUrl);
      if (!abs) return full;
      const proxied = buildProxyUrl(sessionId, sig, abs);
      return `${prefix}${attrName}="${proxied}"`;
    }
  );

  // Ensure <form> without explicit action attribute posts back through proxy
  out = out.replace(/<form\b(?![^>]*\baction\s*=)([^>]*)>/gi, (_full, attrs) => {
    const proxied = buildProxyUrl(sessionId, sig, finalUrl);
    return `<form${attrs} action="${proxied}">`;
  });

  // Neutralize target="_top" / target="_parent"
  out = out.replace(
    /(\starget\s*=\s*["']?)_(?:top|parent)(["']?)/gi,
    '$1_self$2'
  );

  // Rewrite srcset attributes
  out = out.replace(
    /(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (_full, prefix, dq, sq) => {
      const val = dq ?? sq ?? '';
      const rewritten = rewriteSrcset(val, finalUrl, sessionId, sig);
      return `${prefix}"${rewritten}"`;
    }
  );

  // Rewrite inline CSS url(...) inside <style> tags
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_full, open, css, close) => {
    return `${open}${rewriteCssText(css, finalUrl, sessionId, sig)}${close}`;
  });

  const shim = buildRuntimeShimScript({
    sessionId,
    sig,
    finalUrl,
    nonHttpOnlyCookies,
  });

  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (match) => `${match}\n${shim}`);
  } else if (/<html\b[^>]*>/i.test(out)) {
    out = out.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${shim}</head>`);
  } else {
    out = `${shim}\n${out}`;
  }

  return out;
}

function renderBlockedOrErrorHtml(params: {
  title: string;
  message: string;
  targetUrl: string;
  statusCode?: number;
}): string {
  const safeTitle = params.title.replace(/[<>&"]/g, '');
  const safeMsg = params.message.replace(/[<>&"]/g, '');
  const safeUrl = params.targetUrl.replace(/[<>&"]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 32px 20px; display: flex; justify-content: center; }
  .card { max-width: 540px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 18px; color: #f8fafc; }
  p { margin: 0 0 14px; font-size: 13px; line-height: 1.55; color: #cbd5e1; }
  code { display: block; word-break: break-all; background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 8px 10px; font-size: 11px; color: #94a3b8; margin-bottom: 14px; }
</style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}${params.statusCode ? ` (${params.statusCode})` : ''}</h1>
    <p>${safeMsg}</p>
    <code>${safeUrl}</code>
    <p>Tip: Try toggling <strong>Mobile / Desktop UA</strong> in the toolbar, switching to <strong>Reader &amp; Media</strong>, or opening the site directly using <strong>Open External</strong>.</p>
  </div>
</body>
</html>`;
}

export async function handleBrowserProxyRequest(req: Request, res: Response): Promise<void> {
  // Handle CORS preflight cleanly for proxied fetches running inside opaque-origin sandbox
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
    return;
  }

  const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx.trim() : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
  const rawTarget = typeof req.query.u === 'string' ? req.query.u.trim() : '';

  const sess = getOrValidateSession(sessionId, sig);
  if (!sess) {
    res
      .status(401)
      .type('html')
      .send(
        renderBlockedOrErrorHtml({
          title: 'Browser Session Expired',
          message: 'Please reload this tab or click Go to refresh the secure browser session.',
          targetUrl: rawTarget || '',
        })
      );
    return;
  }

  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicHttpUrl(rawTarget);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid target URL.';
    res
      .status(400)
      .type('html')
      .send(
        renderBlockedOrErrorHtml({
          title: 'Blocked Address',
          message: msg,
          targetUrl: rawTarget,
        })
      );
    return;
  }

  const allowedMethods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);
  const method = req.method.toUpperCase();
  if (!allowedMethods.has(method)) {
    res.status(405).json({ error: 'HTTP method not supported.' });
    return;
  }

  // Extract raw body if present
  const bodyBuffer =
    method !== 'GET' && method !== 'HEAD' && Buffer.isBuffer(req.body) && req.body.length > 0
      ? req.body
      : undefined;

  let currentMethod = method;
  let currentBody = bodyBuffer;
  let upstreamRes: globalThis.Response | null = null;

  try {
    for (let hop = 0; hop < 6; hop++) {
      const { header: cookieHeader } = buildCookieHeader(sess, currentUrl);
      const forwardHeaders: Record<string, string> = {
        'User-Agent': sess.uaMode === 'mobile' ? MOBILE_UA : DESKTOP_UA,
        Accept:
          typeof req.headers.accept === 'string' && req.headers.accept
            ? req.headers.accept
            : 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language':
          typeof req.headers['accept-language'] === 'string' && req.headers['accept-language']
            ? req.headers['accept-language']
            : 'en-US,en;q=0.9',
        Referer: currentUrl.origin + '/',
      };

      if (cookieHeader) {
        forwardHeaders['Cookie'] = cookieHeader;
      }
      if (currentBody && typeof req.headers['content-type'] === 'string') {
        forwardHeaders['Content-Type'] = req.headers['content-type'];
      }
      if (currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        forwardHeaders['Origin'] = currentUrl.origin;
      }

      // Forward safe SPA/AJAX headers (CSRF tokens, Instagram App ID, X-Requested-With, Range)
      const passthroughHeaderNames = [
        'x-csrftoken',
        'x-ig-app-id',
        'x-ig-www-claim',
        'x-asbd-id',
        'x-requested-with',
        'x-fb-lsd',
        'range',
      ];
      for (const hName of passthroughHeaderNames) {
        const val = req.headers[hName];
        if (typeof val === 'string' && val.length > 0 && val.length < 1024) {
          forwardHeaders[hName] = val;
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        upstreamRes = await fetch(currentUrl.toString(), {
          method: currentMethod,
          redirect: 'manual',
          signal: controller.signal,
          headers: forwardHeaders,
          body: currentBody ? new Uint8Array(currentBody) : undefined,
        });
      } finally {
        clearTimeout(timer);
      }

      // Persist upstream Set-Cookie headers into our isolated session Cookie Jar
      const setCookies = getSetCookiesFromHeaders(upstreamRes.headers);
      if (setCookies.length > 0) {
        parseAndStoreSetCookies(sess, currentUrl, setCookies);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        if (!location) break;
        const resolvedNext = new URL(location, currentUrl).toString();
        currentUrl = await assertSafePublicHttpUrl(resolvedNext);

        if (
          upstreamRes.status === 303 ||
          ((upstreamRes.status === 301 || upstreamRes.status === 302) && currentMethod === 'POST')
        ) {
          currentMethod = 'GET';
          currentBody = undefined;
        }
        continue;
      }
      break;
    }
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to connect to the requested website.';
    res
      .status(502)
      .type('html')
      .send(
        renderBlockedOrErrorHtml({
          title: 'Connection Failed',
          message: msg,
          targetUrl: currentUrl.toString(),
        })
      );
    return;
  }

  if (!upstreamRes) {
    res
      .status(502)
      .type('html')
      .send(
        renderBlockedOrErrorHtml({
          title: 'Empty Upstream Response',
          message: 'The website did not return a response.',
          targetUrl: currentUrl.toString(),
        })
      );
    return;
  }

  const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
  const lowerType = contentType.toLowerCase();

  // Read response bytes up to cap
  const reader = upstreamRes.body?.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  if (reader) {
    while (totalBytes < MAX_PROXY_RESPONSE_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.byteLength;
    }
    await reader.cancel().catch(() => {});
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));

  // Copy safe headers while stripping frame-blockers, Set-Cookie, and encoding/length mismatch headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'X-M2M-Final-Url');
  res.setHeader('X-M2M-Final-Url', currentUrl.toString());
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');

  if (lowerType.includes('text/html') || lowerType.includes('application/xhtml+xml')) {
    const rawHtml = buf.toString('utf8');
    const { nonHttpOnlyPairs } = buildCookieHeader(sess, currentUrl);
    const rewrittenHtml = rewriteHtmlDocument({
      html: rawHtml,
      finalUrl: currentUrl.toString(),
      sessionId: sess.id,
      sig,
      nonHttpOnlyCookies: nonHttpOnlyPairs,
    });
    res.status(upstreamRes.status).send(rewrittenHtml);
    return;
  }

  if (lowerType.includes('text/css')) {
    const cssText = buf.toString('utf8');
    const rewrittenCss = rewriteCssText(cssText, currentUrl.toString(), sess.id, sig);
    res.status(upstreamRes.status).send(rewrittenCss);
    return;
  }

  res.status(upstreamRes.status).send(buf);
}
