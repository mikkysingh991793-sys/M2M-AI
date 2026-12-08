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
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36';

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
  let out = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, ref) => {
    const abs = tryResolveHttpUrl(ref, baseUrl);
    if (!abs) return full;
    const proxied = buildProxyUrl(sessionId, sig, abs);
    return `url(${quote || '"'}${proxied}${quote || '"'})`;
  });
  out = out.replace(/@import\s+(['"])([^'"]+)\1/gi, (full, quote, ref) => {
    const abs = tryResolveHttpUrl(ref, baseUrl);
    if (!abs) return full;
    const proxied = buildProxyUrl(sessionId, sig, abs);
    return `@import ${quote}${proxied}${quote}`;
  });
  return out;
}

function rewriteJavaScriptText(js: string): string {
  if (!js || js.length > 3 * 1024 * 1024) return js;
  let out = js;
  // Normalize explicit window/self/globalThis .top/.parent .location and .location reads/writes
  out = out.replace(
    /(?<![.$\w?])(?:(?:window|self|globalThis)\.)?(window|document|self|globalThis|top|parent)\.location\b/g,
    'window.__m2mLoc'
  );
  // Safeguard standalone `location.<prop>` against opaque `"null"` iframe origins without breaking local parameters
  out = out.replace(
    /(?<![.$\w?])location\.(href|origin|pathname|search|hash|host|hostname|port|protocol|assign|replace|reload)\b/g,
    '(window.__m2mLocOr(typeof location!=="undefined"?location:null)).$1'
  );
  return out;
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

  var NativeURL = window.URL;
  var NativeLocation = window.location;
  var NativeLocAssign =
    NativeLocation && typeof NativeLocation.assign === "function"
      ? NativeLocation.assign.bind(NativeLocation)
      : function(url) { window.location = url; };

  function stripOpaqueNullPrefix(raw) {
    if (typeof raw !== "string") return "";
    var s = raw.trim();
    s = s.replace(/^(?:https?:)?[/][/]null(?=[/]|$|[?]|#)/i, "");
    if (s.indexOf("null/") === 0) s = s.slice(4);
    return s;
  }

  function unwrapProxyBase(candidate) {
    if (typeof candidate !== "string") return "";
    var idx = candidate.indexOf("/api/browser/p?");
    if (idx === -1) return "";
    try {
      var parsedProxy = new NativeURL(candidate.slice(idx), "https://proxy.local");
      var innerU = parsedProxy.searchParams.get("u");
      return innerU || BASE_URL;
    } catch (_) {
      return BASE_URL;
    }
  }

  function toAbs(raw) {
    if (typeof raw !== "string") return "";
    var t = stripOpaqueNullPrefix(raw);
    if (!t || t.charAt(0) === "#" || /^(?:javascript|data|blob|mailto|tel|sms|about|vbscript):/i.test(t)) return "";
    if (t.indexOf("/api/browser/p?") !== -1) {
      return unwrapProxyBase(t);
    }
    try {
      var u = new NativeURL(t, BASE_URL);
      try {
        var baseOrigin = new NativeURL(BASE_URL).origin;
        var isProxyOrigin =
          u.origin === NativeLocation.origin ||
          (NativeLocation.host && u.host === NativeLocation.host);
        if (isProxyOrigin && u.pathname.indexOf("/api/browser/") !== 0) {
          u = new NativeURL(u.pathname + u.search + u.hash, baseOrigin);
        }
      } catch (_reanchorErr) {}
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      return u.toString();
    } catch (e) {
      return "";
    }
  }

  function toProxy(raw) {
    if (typeof raw !== "string") return raw;
    if (raw.indexOf("/api/browser/p?") === 0) {
      return raw;
    }
    if (raw.indexOf("/api/browser/p?") !== -1) {
      var relIdx = raw.indexOf("/api/browser/p?");
      return raw.slice(relIdx);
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

  // Virtual target Location & Origin shims so Google Sign-In & Instagram Comet routers read real domain/pathnames
  function navigateProxied(nextUrl) {
    var proxied = toProxy(String(nextUrl || ""));
    if (!proxied) return;
    var nextAbs = unwrapProxyBase(proxied) || toAbs(String(nextUrl || ""));
    if (nextAbs) {
      BASE_URL = nextAbs;
      notifyParent({ type: "nav", url: nextAbs, title: document.title || "" });
    }
    NativeLocAssign(proxied);
  }

  function buildVirtualLocation() {
    var parsed;
    try {
      parsed = new NativeURL(BASE_URL);
    } catch (_e) {
      parsed = new NativeURL("https://example.com/");
    }
    return {
      get href() { return BASE_URL; },
      set href(v) { navigateProxied(v); },
      get protocol() { return parsed.protocol; },
      set protocol(v) {
        try { var u = new NativeURL(BASE_URL); u.protocol = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get host() { return parsed.host; },
      set host(v) {
        try { var u = new NativeURL(BASE_URL); u.host = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get hostname() { return parsed.hostname; },
      set hostname(v) {
        try { var u = new NativeURL(BASE_URL); u.hostname = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get port() { return parsed.port; },
      set port(v) {
        try { var u = new NativeURL(BASE_URL); u.port = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get pathname() { return parsed.pathname || "/"; },
      set pathname(v) {
        try { var u = new NativeURL(BASE_URL); u.pathname = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get search() { return parsed.search; },
      set search(v) {
        try { var u = new NativeURL(BASE_URL); u.search = String(v); navigateProxied(u.toString()); } catch (_) {}
      },
      get hash() { return parsed.hash; },
      set hash(v) {
        try { var u = new NativeURL(BASE_URL); u.hash = String(v); BASE_URL = u.toString(); NativeLocation.hash = u.hash; } catch (_) {}
      },
      get origin() { return parsed.origin; },
      ancestorOrigins: { length: 0, item: function() { return null; }, contains: function() { return false; } },
      assign: function(u) { navigateProxied(u); },
      replace: function(u) { navigateProxied(u); },
      reload: function() { NativeLocAssign(PROXY_BASE + encodeURIComponent(BASE_URL)); },
      toString: function() { return BASE_URL; },
      valueOf: function() { return BASE_URL; }
    };
  }

  try {
    Object.defineProperty(window, "__m2mLoc", {
      configurable: true,
      get: buildVirtualLocation,
      set: function(v) { navigateProxied(v); }
    });
    Object.defineProperty(document, "__m2mLoc", {
      configurable: true,
      get: buildVirtualLocation,
      set: function(v) { navigateProxied(v); }
    });
    window.__m2mLocOr = function(candidate) {
      if (candidate && candidate === NativeLocation) {
        return buildVirtualLocation();
      }
      return candidate || buildVirtualLocation();
    };
  } catch (e) {}

  try {
    Object.defineProperty(window, "origin", {
      configurable: true,
      get: function() { try { return new NativeURL(BASE_URL).origin; } catch (_) { return "null"; } }
    });
  } catch (e) {}
  try {
    Object.defineProperty(document, "domain", {
      configurable: true,
      get: function() { try { return new NativeURL(BASE_URL).hostname; } catch (_) { return ""; } },
      set: function() {}
    });
  } catch (e) {}
  try {
    Object.defineProperty(document, "URL", {
      configurable: true,
      get: function() { return BASE_URL; }
    });
    Object.defineProperty(document, "documentURI", {
      configurable: true,
      get: function() { return BASE_URL; }
    });
    Object.defineProperty(document, "referrer", {
      configurable: true,
      get: function() { try { return new NativeURL(BASE_URL).origin + "/"; } catch (_) { return ""; } }
    });
  } catch (e) {}

  // Safe URL constructor shim so opaque sandbox origins ("null" / "about:srcdoc") resolve against BASE_URL
  try {
    if (typeof NativeURL === "function") {
      var WrappedURL = function(input, base) {
        if (!(this instanceof WrappedURL)) {
          return base !== undefined ? NativeURL(input, base) : NativeURL(input);
        }
        var safeInput = input;
        if (typeof safeInput === "string") {
          if (safeInput.indexOf("/api/browser/p?") !== -1) {
            safeInput = unwrapProxyBase(safeInput) || BASE_URL;
          } else {
            safeInput = stripOpaqueNullPrefix(safeInput) || safeInput;
          }
        } else if (safeInput && typeof safeInput === "object" && typeof safeInput.href === "string") {
          safeInput = safeInput.href;
        }
        var safeBase = base;
        if (safeBase && typeof safeBase === "object") {
          safeBase = typeof safeBase.href === "string" ? safeBase.href : String(safeBase);
        }
        if (typeof safeBase === "string") {
          var lb = safeBase.trim().toLowerCase();
          if (lb === "null" || lb === "about:blank" || lb === "about:srcdoc") {
            safeBase = BASE_URL;
          } else if (safeBase.indexOf("/api/browser/p") !== -1) {
            safeBase = unwrapProxyBase(safeBase) || BASE_URL;
          }
        }
        try {
          return safeBase !== undefined ? new NativeURL(safeInput, safeBase) : new NativeURL(safeInput);
        } catch (err) {
          if (typeof safeInput === "string" && (safeInput.charAt(0) === "/" || safeInput.charAt(0) === "?" || safeInput.charAt(0) === "#")) {
            return new NativeURL(safeInput, BASE_URL);
          }
          throw err;
        }
      };
      WrappedURL.prototype = NativeURL.prototype;
      WrappedURL.createObjectURL = NativeURL.createObjectURL ? NativeURL.createObjectURL.bind(NativeURL) : undefined;
      WrappedURL.revokeObjectURL = NativeURL.revokeObjectURL ? NativeURL.revokeObjectURL.bind(NativeURL) : undefined;
      if (typeof NativeURL.canParse === "function") {
        WrappedURL.canParse = function(u, b) {
          try {
            var nextB = b && typeof b === "object" && typeof b.href === "string" ? b.href : b;
            return NativeURL.canParse(u, nextB === "null" ? BASE_URL : nextB);
          } catch (e) { return false; }
        };
      }
      window.URL = WrappedURL;
    }
  } catch (e) {}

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

  // Safe IndexedDB, CacheStorage, BroadcastChannel & ServiceWorker shims on opaque origins
  try {
    var idbCheck = window.indexedDB;
    if (idbCheck && typeof idbCheck.open === "function") {
      try {
        var testReq = idbCheck.open("__m2m_probe", 1);
        if (testReq && typeof testReq.abort === "function") { try { testReq.abort(); } catch (_) {} }
      } catch (secErr) {
        var fakeIdb = {
          open: function() {
            var req = { result: null, error: secErr, onerror: null, onsuccess: null, onupgradeneeded: null };
            setTimeout(function() { if (typeof req.onerror === "function") req.onerror({ target: req }); }, 0);
            return req;
          },
          deleteDatabase: function() {
            var req = { onerror: null, onsuccess: null };
            setTimeout(function() { if (typeof req.onsuccess === "function") req.onsuccess({ target: req }); }, 0);
            return req;
          }
        };
        try { Object.defineProperty(window, "indexedDB", { value: fakeIdb, configurable: true }); } catch (_) {}
      }
    }
  } catch (e) {}

  try {
    if ("BroadcastChannel" in window) {
      var OrigBC = window.BroadcastChannel;
      try { new OrigBC("__m2m_bc").close(); } catch (_) {
        window.BroadcastChannel = function(name) {
          this.name = name;
          this.onmessage = null;
          this.postMessage = function() {};
          this.close = function() {};
          this.addEventListener = function() {};
          this.removeEventListener = function() {};
        };
      }
    }
  } catch (e) {}

  try {
    if (navigator && !navigator.serviceWorker) {
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          register: function() { return Promise.resolve({ scope: BASE_URL }); },
          getRegistration: function() { return Promise.resolve(undefined); },
          getRegistrations: function() { return Promise.resolve([]); },
          ready: new Promise(function() {}),
          addEventListener: function() {},
          removeEventListener: function() {}
        }
      });
    }
  } catch (e) {}

  // Safe CacheStorage, Web Locks, Integrity & Worker shims for sandboxed frames (e.g. Instagram / Meta login SPAs)
  try {
    var fakeCaches = {
      open: function() {
        return Promise.resolve({
          match: function() { return Promise.resolve(undefined); },
          matchAll: function() { return Promise.resolve([]); },
          add: function() { return Promise.resolve(); },
          addAll: function() { return Promise.resolve(); },
          put: function() { return Promise.resolve(); },
          delete: function() { return Promise.resolve(false); },
          keys: function() { return Promise.resolve([]); }
        });
      },
      match: function() { return Promise.resolve(undefined); },
      has: function() { return Promise.resolve(false); },
      delete: function() { return Promise.resolve(false); },
      keys: function() { return Promise.resolve([]); }
    };
    if (!window.caches) {
      Object.defineProperty(window, "caches", { configurable: true, value: fakeCaches });
    } else {
      try {
        window.caches.keys().catch(function() {});
      } catch (_cErr) {
        Object.defineProperty(window, "caches", { configurable: true, value: fakeCaches });
      }
    }
  } catch (e) {}

  try {
    if (navigator && !navigator.locks) {
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: {
          request: function(_name, optsOrCb, maybeCb) {
            var cb = typeof optsOrCb === "function" ? optsOrCb : maybeCb;
            try { return Promise.resolve(typeof cb === "function" ? cb({}) : undefined); }
            catch (err) { return Promise.reject(err); }
          },
          query: function() { return Promise.resolve({ held: [], pending: [] }); }
        }
      });
    }
  } catch (e) {}

  try {
    if (window.HTMLScriptElement && window.HTMLScriptElement.prototype) {
      Object.defineProperty(window.HTMLScriptElement.prototype, "integrity", {
        configurable: true,
        get: function() { return ""; },
        set: function() {}
      });
    }
    if (window.HTMLLinkElement && window.HTMLLinkElement.prototype) {
      Object.defineProperty(window.HTMLLinkElement.prototype, "integrity", {
        configurable: true,
        get: function() { return ""; },
        set: function() {}
      });
    }
  } catch (e) {}

  try {
    if (typeof window.Worker === "function") {
      var NativeWorker = window.Worker;
      window.Worker = function(scriptURL, options) {
        var nextUrl = typeof scriptURL === "string" ? toProxy(scriptURL) : scriptURL;
        try {
          return new NativeWorker(nextUrl, options);
        } catch (_wErr) {
          return {
            onmessage: null,
            onerror: null,
            postMessage: function() {},
            terminate: function() {},
            addEventListener: function() {},
            removeEventListener: function() {}
          };
        }
      };
      window.Worker.prototype = NativeWorker.prototype;
    }
  } catch (e) {}

  // Safe document.cookie polyfill seeded with non-HttpOnly cookies from server jar
  try {
    var _ckCheck = document.cookie;
    void _ckCheck;
  } catch (e) {}
  var cookieMap = Object.create(null);
  function syncCookiesFromHeader(rawJson) {
    if (!rawJson) return;
    try {
      var pairs = JSON.parse(rawJson);
      if (Array.isArray(pairs)) {
        pairs.forEach(function(pair) {
          if (pair && pair[0]) cookieMap[pair[0]] = pair[1] || "";
        });
      }
    } catch (_e) {}
  }
  try {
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

  // Patch fetch (handles string, Request, URL, and syncs live cookies header)
  if (typeof window.fetch === "function") {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var p;
      try {
        if (typeof input === "string") {
          p = origFetch(toProxy(input), init);
        } else if (input && typeof input === "object" && NativeURL && input instanceof NativeURL) {
          p = origFetch(toProxy(input.toString()), init);
        } else if (input && typeof input === "object" && typeof input.url === "string") {
          var rewritten = toProxy(input.url);
          if (rewritten !== input.url) {
            var nextReq = new Request(rewritten, input);
            p = origFetch(nextReq, init);
          } else {
            p = origFetch(input, init);
          }
        } else {
          p = origFetch(input, init);
        }
      } catch (e) {
        p = origFetch(input, init);
      }
      if (p && typeof p.then === "function") {
        p.then(function(resp) {
          try {
            if (resp && resp.headers && typeof resp.headers.get === "function") {
              syncCookiesFromHeader(resp.headers.get("X-M2M-Set-Cookies"));
            }
          } catch (_e) {}
        }).catch(function() {});
      }
      return p;
    };
  }

  // Patch XMLHttpRequest
  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    var origOpen = window.XMLHttpRequest.prototype.open;
    var origSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === "string") {
        args[1] = toProxy(url);
      } else if (url && typeof url === "object" && NativeURL && url instanceof NativeURL) {
        args[1] = toProxy(url.toString());
      }
      return origOpen.apply(this, args);
    };
    window.XMLHttpRequest.prototype.send = function() {
      var xhr = this;
      try {
        xhr.addEventListener("readystatechange", function() {
          if (xhr.readyState >= 2) {
            try { syncCookiesFromHeader(xhr.getResponseHeader("X-M2M-Set-Cookies")); } catch (_e) {}
          }
        });
      } catch (_e) {}
      return origSend.apply(this, arguments);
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

  // Intercept dynamic DOM src/href/action updates and block SRI/crossorigin locks on proxied nodes
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    var lower = String(name || "").toLowerCase();
    if (lower === "integrity" || lower === "crossorigin") {
      return;
    }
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

  // Capture link clicks & GET/POST form submits so query parameters stay wrapped under ?u=
  document.addEventListener("click", function(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!el) return;
    var rawHref = el.getAttribute("href") || "";
    if (!rawHref || rawHref.charAt(0) === "#") return;
    if (rawHref.indexOf("/api/browser/p?") === 0) {
      if (el.getAttribute("target") === "_blank") {
        ev.preventDefault();
        try {
          var u = new NativeURL(rawHref, "https://proxy.local").searchParams.get("u");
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

  function routeFormSubmission(form) {
    var method = String(form.getAttribute("method") || "GET").toUpperCase();
    var rawAction = form.getAttribute("action") || BASE_URL;
    var targetAction = rawAction.indexOf("/api/browser/p") !== -1 ? (unwrapProxyBase(rawAction) || BASE_URL) : toAbs(rawAction) || BASE_URL;
    if (method === "GET") {
      var destUrl = new NativeURL(targetAction);
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === "string") destUrl.searchParams.append(key, val);
      });
      navigateProxied(destUrl.toString());
      return true;
    }
    form.setAttribute("action", toProxy(targetAction));
    if (form.getAttribute("target") === "_top" || form.getAttribute("target") === "_parent") {
      form.setAttribute("target", "_self");
    }
    return false;
  }

  document.addEventListener("submit", function(ev) {
    if (ev.defaultPrevented) return;
    var form = ev.target;
    if (!form || !form.tagName || form.tagName.toUpperCase() !== "FORM") return;
    try {
      if (routeFormSubmission(form)) {
        ev.preventDefault();
      }
    } catch (_formErr) {}
  }, false);

  if (window.HTMLFormElement && window.HTMLFormElement.prototype && window.HTMLFormElement.prototype.submit) {
    var origFormSubmit = window.HTMLFormElement.prototype.submit;
    window.HTMLFormElement.prototype.submit = function() {
      try {
        if (routeFormSubmission(this)) {
          return;
        }
      } catch (_fErr) {}
      return origFormSubmit.call(this);
    };
  }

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

  // Remove frame-blocking meta tags, existing <base> tags, and blocking crossorigin/integrity attrs on proxied scripts/links
  out = out
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?\s*(?:content-security-policy|x-frame-options)\s*["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/(<(?:script|link|img)\b[^>]*?)\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '$1')
    .replace(/(<(?:script|link)\b[^>]*?)\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');

  // Rewrite <meta http-equiv="refresh" content="0;url=..."> to stay inside proxy
  out = out.replace(
    /(<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["']\s*\d+\s*;\s*url=)([^"']+)(["'][^>]*>)/gi,
    (full, prefix, rawRef, suffix) => {
      const abs = tryResolveHttpUrl(rawRef, finalUrl);
      if (!abs) return full;
      return `${prefix}${buildProxyUrl(sessionId, sig, abs)}${suffix}`;
    }
  );

  // Rewrite ALL src / href / action / poster / data attributes per tag cleanly
  out = out.replace(
    /<(a|area|link|script|img|iframe|video|audio|source|track|embed|form|object)\b([^>]*)>/gi,
    (_full, tagName, attrs) => {
      const updatedAttrs = String(attrs).replace(
        /(\s)(href|src|action|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
        (attrFull, space, attrName, dq, sq, bare) => {
          const rawVal = (dq ?? sq ?? bare ?? '').replace(/&amp;/gi, '&');
          const abs = tryResolveHttpUrl(rawVal, finalUrl);
          if (!abs) return attrFull;
          const proxied = buildProxyUrl(sessionId, sig, abs);
          return `${space}${attrName}="${proxied}"`;
        }
      );
      return `<${tagName}${updatedAttrs}>`;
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
      const val = (dq ?? sq ?? '').replace(/&amp;/gi, '&');
      const rewritten = rewriteSrcset(val, finalUrl, sessionId, sig);
      return `${prefix}"${rewritten}"`;
    }
  );

  // Rewrite inline style="...url(...)..." attributes
  out = out.replace(
    /(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (_full, prefix, dq, sq) => {
      const val = dq ?? sq ?? '';
      if (!/url\(/i.test(val)) return _full;
      const quoteChar = dq !== undefined ? '"' : "'";
      return `${prefix}${quoteChar}${rewriteCssText(val, finalUrl, sessionId, sig)}${quoteChar}`;
    }
  );

  // Rewrite inline CSS url(...) / @import inside <style> tags
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_full, open, css, close) => {
    return `${open}${rewriteCssText(css, finalUrl, sessionId, sig)}${close}`;
  });

  // Rewrite inline executable <script> blocks (skipping JSON data/importmaps) for virtual window.location
  out = out.replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi, (full, open, attrs, body, close) => {
    if (!body || !body.trim()) return full;
    const attrStr = String(attrs || '');
    if (/\bsrc\s*=|\bdata-m2m-shim\b/i.test(attrStr)) return full;
    const typeMatch = attrStr.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (typeMatch) {
      const scriptType = (typeMatch[1] || typeMatch[2] || typeMatch[3] || '').trim().toLowerCase();
      if (
        scriptType &&
        !scriptType.includes('javascript') &&
        !scriptType.includes('ecmascript') &&
        scriptType !== 'module'
      ) {
        return full;
      }
    }
    return `${open}${rewriteJavaScriptText(body)}${close}`;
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
      const reqAccept =
        typeof req.headers.accept === 'string' && req.headers.accept && req.headers.accept !== '*/*'
          ? req.headers.accept
          : 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
      const isHtmlDocRequest =
        reqAccept.includes('text/html') || reqAccept.includes('application/xhtml+xml');
      const targetHost = currentUrl.hostname.toLowerCase();
      const requiresSecFetchHeaders =
        targetHost.endsWith('facebook.com') ||
        targetHost.endsWith('fb.com') ||
        targetHost.endsWith('messenger.com') ||
        targetHost.endsWith('instagram.com') ||
        targetHost.endsWith('threads.net');

      const forwardHeaders: Record<string, string> = {
        'User-Agent': sess.uaMode === 'mobile' ? MOBILE_UA : DESKTOP_UA,
        Accept: reqAccept,
        'Accept-Language':
          typeof req.headers['accept-language'] === 'string' && req.headers['accept-language']
            ? req.headers['accept-language']
            : 'en-US,en;q=0.9',
        'Sec-CH-UA': '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"',
        'Sec-CH-UA-Mobile': sess.uaMode === 'mobile' ? '?1' : '?0',
        'Sec-CH-UA-Platform': sess.uaMode === 'mobile' ? '"Android"' : '"Windows"',
        ...(requiresSecFetchHeaders
          ? isHtmlDocRequest
            ? {
                'Sec-Fetch-Dest': 'document',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': 'none',
                'Sec-Fetch-User': '?1',
              }
            : {
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-origin',
              }
          : {}),
      };

      if (cookieHeader) {
        forwardHeaders['Cookie'] = cookieHeader;
      }
      if (currentBody && typeof req.headers['content-type'] === 'string') {
        forwardHeaders['Content-Type'] = req.headers['content-type'];
      }
      if (currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        forwardHeaders['Origin'] = currentUrl.origin;
        forwardHeaders['Referer'] = currentUrl.origin + '/';
      } else if (!isHtmlDocRequest || requiresSecFetchHeaders) {
        forwardHeaders['Referer'] = currentUrl.origin + '/';
      }

      // Forward safe SPA/AJAX headers (Google/Meta/standard CSRF & RPC headers, Range)
      const passthroughHeaderNames = [
        'x-csrftoken',
        'x-csrf-token',
        'x-xsrf-token',
        'x-ig-app-id',
        'x-ig-www-claim',
        'x-instagram-ajax',
        'x-asbd-id',
        'x-requested-with',
        'x-fb-lsd',
        'x-fb-friendly-name',
        'x-bloks-version-id',
        'x-root-field-name',
        'x-same-domain',
        'google-accounts-xsrf',
        'x-goog-authuser',
        'x-goog-visitor-id',
        'x-goog-encode-response-if-executable',
        'x-client-data',
        'authorization',
        'range',
      ];
      for (const hName of passthroughHeaderNames) {
        const val = req.headers[hName];
        if (typeof val === 'string' && val.length > 0 && val.length < 2048) {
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
  const { nonHttpOnlyPairs } = buildCookieHeader(sess, currentUrl);
  const serializedCookies = JSON.stringify(nonHttpOnlyPairs);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'X-M2M-Final-Url, X-M2M-Set-Cookies');
  res.setHeader('X-M2M-Final-Url', currentUrl.toString());
  if (serializedCookies.length <= 4096) {
    res.setHeader('X-M2M-Set-Cookies', serializedCookies);
  }
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');

  if (lowerType.includes('text/html') || lowerType.includes('application/xhtml+xml')) {
    const rawHtml = buf.toString('utf8');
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

  if (lowerType.includes('javascript') || lowerType.includes('ecmascript')) {
    const jsText = buf.toString('utf8');
    const rewrittenJs = rewriteJavaScriptText(jsText);
    res.status(upstreamRes.status).send(rewrittenJs);
    return;
  }

  res.status(upstreamRes.status).send(buf);
}
