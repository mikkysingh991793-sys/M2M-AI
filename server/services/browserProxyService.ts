import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { assertSafePublicHttpUrl } from './webBrowserService.ts';
import {
  runAdvancedBrowserSearch,
  type SearchResponsePayload,
} from './browserSearchService.ts';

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
  safeMode: boolean;
  cookies: Map<string, StoredCookie>;
  originStorage: Map<string, Record<string, string>>;
  sessionStorageMap: Map<string, Record<string, string>>;
  blockedTrackerCount: number;
  createdAt: number;
  lastUsedAt: number;
}

const SESSION_SECRET =
  process.env.BROWSER_PROXY_SECRET && process.env.BROWSER_PROXY_SECRET.trim().length >= 16
    ? process.env.BROWSER_PROXY_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const sessions = new Map<string, BrowserProxySession>();
const MAX_SESSIONS = 200;
const MAX_COOKIES_PER_SESSION = 300;
const MAX_ORIGINS_PER_SESSION = 40;
const MAX_STORAGE_BYTES_PER_ORIGIN = 64 * 1024;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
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
  uaMode: BrowserUserAgentMode = 'desktop',
  safeMode = true
): { sessionId: string; sig: string; isIncognito: boolean; uaMode: BrowserUserAgentMode; safeMode: boolean } {
  pruneExpiredSessions();
  const id = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  sessions.set(id, {
    id,
    isIncognito,
    uaMode,
    safeMode,
    cookies: new Map(),
    originStorage: new Map(),
    sessionStorageMap: new Map(),
    blockedTrackerCount: 0,
    createdAt: now,
    lastUsedAt: now,
  });
  return {
    sessionId: id,
    sig: signSessionId(id),
    isIncognito,
    uaMode,
    safeMode,
  };
}

export function checkBrowserProxySession(sessionId: string, sig: string): boolean {
  return getOrValidateSession(sessionId, sig) !== null;
}

export function updateBrowserProxySessionUa(
  sessionId: string,
  sig: string,
  uaMode: BrowserUserAgentMode,
  safeMode?: boolean
): boolean {
  if (!verifySessionSignature(sessionId, sig)) return false;
  const sess = sessions.get(sessionId);
  if (!sess) return false;
  sess.uaMode = uaMode;
  if (typeof safeMode === 'boolean') {
    sess.safeMode = safeMode;
  }
  sess.lastUsedAt = Date.now();
  return true;
}

export function destroyBrowserProxySession(sessionId: string, sig: string): boolean {
  if (!verifySessionSignature(sessionId, sig)) return false;
  const existed = sessions.delete(sessionId);
  return existed;
}

export interface SessionCookieSummary {
  key: string;
  name: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  valuePreview: string;
  expiresAt: number | null;
}

export interface SessionStorageOriginSummary {
  origin: string;
  localKeys: string[];
  sessionKeys: string[];
  localCount: number;
  sessionCount: number;
}

export function getBrowserProxySessionData(
  sessionId: string,
  sig: string
): {
  isIncognito: boolean;
  uaMode: BrowserUserAgentMode;
  safeMode: boolean;
  blockedTrackerCount: number;
  cookies: SessionCookieSummary[];
  storage: SessionStorageOriginSummary[];
} | null {
  const sess = getOrValidateSession(sessionId, sig);
  if (!sess) return null;

  const cookies: SessionCookieSummary[] = [];
  const now = Date.now();
  for (const [key, cookie] of sess.cookies.entries()) {
    if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
      sess.cookies.delete(key);
      continue;
    }
    const val = cookie.value || '';
    const valuePreview =
      cookie.httpOnly
        ? `Protected (${val.length} chars)`
        : val.length > 28
          ? `${val.slice(0, 24)}…`
          : val;
    cookies.push({
      key,
      name: cookie.name,
      domain: cookie.domain,
      path: cookie.path,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      valuePreview,
      expiresAt: cookie.expiresAt,
    });
  }

  const origins = new Set<string>([
    ...sess.originStorage.keys(),
    ...sess.sessionStorageMap.keys(),
  ]);
  const storage: SessionStorageOriginSummary[] = Array.from(origins).map((origin) => {
    const localObj = sess.originStorage.get(origin) || {};
    const sessObj = sess.sessionStorageMap.get(origin) || {};
    const localKeys = Object.keys(localObj);
    const sessionKeys = Object.keys(sessObj);
    return {
      origin,
      localKeys: localKeys.slice(0, 40),
      sessionKeys: sessionKeys.slice(0, 40),
      localCount: localKeys.length,
      sessionCount: sessionKeys.length,
    };
  });

  return {
    isIncognito: sess.isIncognito,
    uaMode: sess.uaMode,
    safeMode: sess.safeMode,
    blockedTrackerCount: sess.blockedTrackerCount,
    cookies,
    storage,
  };
}

export function clearBrowserProxySessionData(
  sessionId: string,
  sig: string,
  options: {
    domain?: string;
    origin?: string;
    clearCookies?: boolean;
    clearStorage?: boolean;
  }
): { clearedCookies: number; clearedOrigins: number } | null {
  const sess = getOrValidateSession(sessionId, sig);
  if (!sess) return null;

  let clearedCookies = 0;
  let clearedOrigins = 0;

  if (options.clearCookies) {
    if (options.domain) {
      const targetDom = options.domain.trim().toLowerCase();
      for (const [key, cookie] of sess.cookies.entries()) {
        if (domainMatches(targetDom, cookie.domain, cookie.hostOnly) || cookie.domain === targetDom) {
          sess.cookies.delete(key);
          clearedCookies++;
        }
      }
    } else {
      clearedCookies = sess.cookies.size;
      sess.cookies.clear();
    }
  }

  if (options.clearStorage) {
    if (options.origin) {
      const targetOrigin = options.origin.trim();
      const deletedLocal = sess.originStorage.delete(targetOrigin);
      const deletedSess = sess.sessionStorageMap.delete(targetOrigin);
      if (deletedLocal || deletedSess) clearedOrigins = 1;
    } else {
      const origins = new Set<string>([
        ...sess.originStorage.keys(),
        ...sess.sessionStorageMap.keys(),
      ]);
      clearedOrigins = origins.size;
      sess.originStorage.clear();
      sess.sessionStorageMap.clear();
    }
  }

  return { clearedCookies, clearedOrigins };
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

function mergeClientCookieEntries(
  sess: BrowserProxySession,
  targetUrl: URL,
  entries: Array<{ name?: unknown; value?: unknown; remove?: unknown }>
): void {
  const reqHost = targetUrl.hostname.toLowerCase();
  const isHttps = targetUrl.protocol === 'https:';
  for (const item of entries.slice(0, 60)) {
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name || name.length > 180 || /[;=\s]/.test(name)) continue;
    const remove = Boolean(item.remove);
    if (remove) {
      for (const [key, stored] of sess.cookies.entries()) {
        if (stored.name === name && !stored.httpOnly && domainMatches(reqHost, stored.domain, stored.hostOnly)) {
          sess.cookies.delete(key);
        }
      }
      continue;
    }
    const value = typeof item.value === 'string' ? item.value : '';
    if (value.length > 4096) continue;
    // Update existing matching non-HttpOnly cookie entry if present, otherwise store host-level cookie
    let updatedExisting = false;
    for (const stored of sess.cookies.values()) {
      if (stored.name === name && !stored.httpOnly && domainMatches(reqHost, stored.domain, stored.hostOnly)) {
        stored.value = value;
        updatedExisting = true;
      }
    }
    if (!updatedExisting) {
      const key = `${reqHost}|/|${name}`;
      if (sess.cookies.size >= MAX_COOKIES_PER_SESSION && !sess.cookies.has(key)) {
        const firstKey = sess.cookies.keys().next().value;
        if (firstKey) sess.cookies.delete(firstKey);
      }
      sess.cookies.set(key, {
        name,
        value,
        domain: reqHost,
        hostOnly: true,
        path: '/',
        secure: isHttps,
        httpOnly: false,
        expiresAt: null,
      });
    }
  }
}

export function syncBrowserProxyClientCookies(
  sessionId: string,
  sig: string,
  targetUrlStr: string,
  entries: Array<{ name?: unknown; value?: unknown; remove?: unknown }>
): boolean {
  const sess = getOrValidateSession(sessionId, sig);
  if (!sess) return false;
  try {
    const parsed = new URL(targetUrlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    mergeClientCookieEntries(sess, parsed, entries);
    return true;
  } catch {
    return false;
  }
}

export function syncBrowserProxyOriginStorage(
  sessionId: string,
  sig: string,
  targetUrlStr: string,
  storageType: 'local' | 'session',
  rawData: Record<string, unknown>
): boolean {
  const sess = getOrValidateSession(sessionId, sig);
  if (!sess) return false;
  try {
    const parsed = new URL(targetUrlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const origin = parsed.origin;
    const targetMap = storageType === 'session' ? sess.sessionStorageMap : sess.originStorage;
    const sanitized: Record<string, string> = {};
    let totalBytes = 0;
    let count = 0;
    for (const [k, v] of Object.entries(rawData)) {
      if (count >= 80) break;
      if (typeof k !== 'string' || !k || k.length > 256) continue;
      const strVal = typeof v === 'string' ? v : String(v ?? '');
      if (strVal.length > 16384) continue;
      if (totalBytes + k.length + strVal.length > MAX_STORAGE_BYTES_PER_ORIGIN) break;
      sanitized[k] = strVal;
      totalBytes += k.length + strVal.length;
      count++;
    }
    if (targetMap.size >= MAX_ORIGINS_PER_SESSION && !targetMap.has(origin)) {
      const oldestOrigin = targetMap.keys().next().value;
      if (oldestOrigin) targetMap.delete(oldestOrigin);
    }
    targetMap.set(origin, sanitized);
    return true;
  } catch {
    return false;
  }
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
      // Clear shadowed host/parent entries for the same cookie name & path so stale values don't linger
      for (const [existingKey, existing] of sess.cookies.entries()) {
        if (
          existing.name === name &&
          existing.path === cookiePath &&
          domainMatches(reqHost, existing.domain, existing.hostOnly)
        ) {
          sess.cookies.delete(existingKey);
        }
      }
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
  if (!js || js.length > MAX_PROXY_RESPONSE_BYTES) return js;
  let out = js;
  // Normalize window/document/top/parent .location reads/writes to virtual __m2mLoc (zero quotes so string literals stay intact)
  out = out.replace(
    /(?<![.$\w?])(?:(?:window|self|globalThis)\.)?(window|document|top|parent)\.location\b/g,
    'window.__m2mLoc'
  );
  // Safeguard self/globalThis/standalone `location.<prop>` cleanly in both Window & Worker scopes without inserting quotes
  out = out.replace(
    /(?<![.$\w?])(?:(?:self|globalThis)\.)location\.(href|origin|pathname|search|hash|host|hostname|port|protocol|assign|replace|reload)\b/g,
    '(typeof window!=typeof void 0&&window.__m2mLocOr?window.__m2mLocOr(location):location).$1'
  );
  out = out.replace(
    /(?<![.$\w?])location\.(href|origin|pathname|search|hash|host|hostname|port|protocol|assign|replace|reload)\b/g,
    '(typeof window!=typeof void 0&&window.__m2mLocOr?window.__m2mLocOr(typeof location==typeof void 0?null:location):location).$1'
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
  localStorageData: Record<string, string>;
  sessionStorageData: Record<string, string>;
  sessionRefreshed?: { sessionId: string; sig: string } | null;
}): string {
  const cfg = safeInlineJson({
    ctx: params.sessionId,
    sig: params.sig,
    baseUrl: params.finalUrl,
    cookies: params.nonHttpOnlyCookies,
    localStorageData: params.localStorageData,
    sessionStorageData: params.sessionStorageData,
    sessionRefreshed: params.sessionRefreshed || null,
  });

  return `<script data-m2m-shim="1">
(function(){
  var CFG = ${cfg};
  var BASE_URL = CFG.baseUrl;
  var PROXY_BASE = "/api/browser/p?ctx=" + encodeURIComponent(CFG.ctx) + "&sig=" + encodeURIComponent(CFG.sig) + "&u=";

  var NativeURL = window.URL;
  var NativeLocation = window.location;
  var NativeParent = window.parent;
  var NativeFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : null;
  var NativeSendBeacon = navigator && typeof navigator.sendBeacon === "function" ? navigator.sendBeacon.bind(navigator) : null;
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
      var innerU = parsedProxy.searchParams.get("u") || parsedProxy.searchParams.get("__m2m_u");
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
    if (!raw || raw.charAt(0) === "#" || /^(?:javascript|data|blob|mailto|tel|sms|about|vbscript):/i.test(raw.trim())) {
      return raw;
    }
    if (raw.indexOf("/api/browser/") === 0) {
      return raw;
    }
    if (raw.indexOf("/api/browser/p?") !== -1) {
      var relIdx = raw.indexOf("/api/browser/p?");
      return raw.slice(relIdx);
    }
    try {
      if (NativeLocation && NativeLocation.origin && raw.indexOf(NativeLocation.origin + "/api/browser/") === 0) {
        return raw.slice(NativeLocation.origin.length);
      }
    } catch (_pOrigErr) {}
    var abs = toAbs(raw);
    if (!abs) return raw;
    return PROXY_BASE + encodeURIComponent(abs);
  }

  function notifyParent(payload) {
    try {
      if (NativeParent && NativeParent !== window) {
        NativeParent.postMessage(Object.assign({ __m2mBrowser: true }, payload), "*");
      }
    } catch (e) {}
  }

  if (CFG.sessionRefreshed && CFG.sessionRefreshed.sessionId && CFG.sessionRefreshed.sig) {
    notifyParent({
      type: "session_refreshed",
      sessionId: CFG.sessionRefreshed.sessionId,
      sig: CFG.sessionRefreshed.sig,
      url: BASE_URL
    });
  }

  function flushAllBeforeNav() {
    try { flushClientCookies(true); } catch (_e) {}
    try {
      if (typeof storageFlushers !== "undefined" && Array.isArray(storageFlushers)) {
        storageFlushers.forEach(function(fn) { try { fn(true); } catch (_) {} });
      }
    } catch (_e2) {}
  }

  // Virtual target Location & Origin shims so Google Sign-In, Meta & shopping routers read real domain/pathnames
  function navigateProxied(nextUrl) {
    var proxied = toProxy(String(nextUrl || ""));
    if (!proxied) return;
    flushAllBeforeNav();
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
      reload: function() {
        flushAllBeforeNav();
        NativeLocAssign(PROXY_BASE + encodeURIComponent(BASE_URL));
      },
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
    Object.defineProperty(window, "frameElement", {
      configurable: true,
      get: function() { return null; }
    });
    Object.defineProperty(window, "top", {
      configurable: true,
      get: function() { return window; }
    });
    Object.defineProperty(window, "parent", {
      configurable: true,
      get: function() { return window; }
    });
    Object.defineProperty(window, "self", {
      configurable: true,
      get: function() { return window; }
    });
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
    Object.defineProperty(document, "baseURI", {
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

  // Persistent origin-isolated Storage synced to backend session so tokens survive page navigations inside opaque sandbox
  var storageFlushers = [];
  function createSyncedStorage(storageType, initialData) {
    var store = Object.create(null);
    if (initialData && typeof initialData === "object") {
      Object.keys(initialData).forEach(function(k) {
        if (typeof initialData[k] === "string") store[k] = initialData[k];
      });
    }
    var timer = null;
    function flushNow(useBeacon) {
      if (timer) { clearTimeout(timer); timer = null; }
      var snapshot = {};
      Object.keys(store).forEach(function(k) { snapshot[k] = store[k]; });
      var payload = JSON.stringify({
        ctx: CFG.ctx,
        sig: CFG.sig,
        url: BASE_URL,
        type: storageType,
        data: snapshot
      });
      if (useBeacon && NativeSendBeacon) {
        try {
          NativeSendBeacon("/api/browser/session/storage", new Blob([payload], { type: "application/json" }));
          return;
        } catch (_bErr) {}
      }
      if (NativeFetch) {
        try {
          NativeFetch("/api/browser/session/storage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true
          }).catch(function() {});
        } catch (_fErr) {}
      }
    }
    storageFlushers.push(flushNow);
    function scheduleFlush() {
      if (timer) return;
      timer = setTimeout(function() { flushNow(false); }, 60);
    }
    var api = {
      get length() { return Object.keys(store).length; },
      key: function(i) { var ks = Object.keys(store); return i >= 0 && i < ks.length ? ks[i] : null; },
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, String(k)) ? store[String(k)] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); scheduleFlush(); },
      removeItem: function(k) { delete store[String(k)]; scheduleFlush(); },
      clear: function() { store = Object.create(null); scheduleFlush(); }
    };
    if (typeof Proxy === "function") {
      try {
        return new Proxy(api, {
          get: function(target, prop) {
            if (prop in target) return target[prop];
            if (typeof prop === "string" && Object.prototype.hasOwnProperty.call(store, prop)) return store[prop];
            return undefined;
          },
          set: function(target, prop, val) {
            if (typeof prop === "string" && !(prop in target)) {
              store[prop] = String(val);
              scheduleFlush();
              return true;
            }
            return false;
          },
          deleteProperty: function(_target, prop) {
            if (typeof prop === "string") {
              delete store[prop];
              scheduleFlush();
            }
            return true;
          },
          ownKeys: function() { return Object.keys(store); },
          getOwnPropertyDescriptor: function(target, prop) {
            if (typeof prop === "string" && Object.prototype.hasOwnProperty.call(store, prop)) {
              return { enumerable: true, configurable: true, value: store[prop] };
            }
            return Object.getOwnPropertyDescriptor(target, prop);
          }
        });
      } catch (_pErr) {}
    }
    return api;
  }

  try {
    var testLs = window.localStorage;
    testLs.setItem("__m2m_test", "1");
    testLs.removeItem("__m2m_test");
  } catch (e) {
    try {
      Object.defineProperty(window, "localStorage", {
        value: createSyncedStorage("local", CFG.localStorageData),
        configurable: true
      });
    } catch (_) {}
    try {
      Object.defineProperty(window, "sessionStorage", {
        value: createSyncedStorage("session", CFG.sessionStorageData),
        configurable: true
      });
    } catch (_) {}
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

  // Safe CacheStorage, Web Locks, Integrity, crossOrigin & Worker shims for sandboxed frames (e.g. Instagram / Meta / Google login SPAs)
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
    [window.HTMLScriptElement, window.HTMLLinkElement].forEach(function(Ctor) {
      if (Ctor && Ctor.prototype) {
        Object.defineProperty(Ctor.prototype, "integrity", {
          configurable: true,
          get: function() { return ""; },
          set: function() {}
        });
      }
    });
    [window.HTMLScriptElement, window.HTMLLinkElement, window.HTMLImageElement, window.HTMLMediaElement].forEach(function(Ctor) {
      if (Ctor && Ctor.prototype) {
        Object.defineProperty(Ctor.prototype, "crossOrigin", {
          configurable: true,
          get: function() { return null; },
          set: function() {}
        });
      }
    });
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

  // Live document.cookie polyfill seeded from server jar + bidirectional sync back to server jar
  try {
    var _ckCheck = document.cookie;
    void _ckCheck;
  } catch (e) {}
  var cookieMap = Object.create(null);
  var pendingCookieOps = Object.create(null);
  var cookieFlushTimer = null;

  function flushClientCookies(useBeacon) {
    if (cookieFlushTimer) { clearTimeout(cookieFlushTimer); cookieFlushTimer = null; }
    var keys = Object.keys(pendingCookieOps);
    if (keys.length === 0) return;
    var batch = keys.map(function(k) { return pendingCookieOps[k]; });
    pendingCookieOps = Object.create(null);
    var bodyStr = JSON.stringify({
      ctx: CFG.ctx,
      sig: CFG.sig,
      url: BASE_URL,
      cookies: batch
    });
    if (useBeacon && NativeSendBeacon) {
      try {
        NativeSendBeacon("/api/browser/session/cookies", new Blob([bodyStr], { type: "application/json" }));
        return;
      } catch (_bcErr) {}
    }
    if (NativeFetch) {
      try {
        NativeFetch("/api/browser/session/cookies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: bodyStr,
          keepalive: true
        }).catch(function() {});
      } catch (_fcErr) {}
    }
  }

  function scheduleCookieFlush() {
    if (cookieFlushTimer) return;
    cookieFlushTimer = setTimeout(function() { flushClientCookies(false); }, 40);
  }

  function getPendingCookieHeaderValue() {
    var keys = Object.keys(pendingCookieOps);
    if (keys.length === 0) return "";
    try {
      var list = keys.map(function(k) { return pendingCookieOps[k]; });
      return JSON.stringify(list);
    } catch (_) {
      return "";
    }
  }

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
        var parts = String(str || "").split(";");
        var first = parts.shift() || "";
        var idx = first.indexOf("=");
        if (idx <= 0) return;
        var name = first.slice(0, idx).trim();
        var value = first.slice(idx + 1).trim();
        if (!name) return;
        var expired = false;
        for (var i = 0; i < parts.length; i++) {
          var attr = parts[i].trim();
          var eq = attr.indexOf("=");
          var aKey = (eq >= 0 ? attr.slice(0, eq) : attr).trim().toLowerCase();
          var aVal = eq >= 0 ? attr.slice(eq + 1).trim() : "";
          if (aKey === "max-age" && Number(aVal) <= 0) expired = true;
          if (aKey === "expires" && aVal) {
            var ts = Date.parse(aVal);
            if (!isNaN(ts) && ts <= Date.now()) expired = true;
          }
        }
        if (expired) {
          delete cookieMap[name];
          pendingCookieOps[name] = { name: name, value: "", remove: true };
        } else {
          cookieMap[name] = value;
          pendingCookieOps[name] = { name: name, value: value };
        }
        scheduleCookieFlush();
      }
    });
  } catch (e) {}

  window.addEventListener("pagehide", function() {
    flushClientCookies(true);
    storageFlushers.forEach(function(fn) { try { fn(true); } catch (_) {} });
  });

  // Patch fetch (handles string, Request, URL safely; attaches pending client cookies & detects session expiry)
  if (NativeFetch) {
    function buildMergedHeaders(reqObj, initObj) {
      var h = new Headers(reqObj && reqObj.headers ? reqObj.headers : undefined);
      if (initObj && initObj.headers) {
        try {
          new Headers(initObj.headers).forEach(function(v, k) { h.set(k, v); });
        } catch (_hErr) {}
      }
      var clientCookiesHdr = getPendingCookieHeaderValue();
      if (clientCookiesHdr) {
        h.set("X-M2M-Client-Cookies", clientCookiesHdr);
      }
      return h;
    }

    function trackFetchResponse(promise) {
      if (promise && typeof promise.then === "function") {
        promise.then(function(resp) {
          try {
            if (resp && resp.headers && typeof resp.headers.get === "function") {
              syncCookiesFromHeader(resp.headers.get("X-M2M-Set-Cookies"));
              if (resp.status === 401 && resp.headers.get("X-M2M-Session-Expired") === "1") {
                notifyParent({ type: "session_expired", url: BASE_URL });
              }
            }
          } catch (_e) {}
        }).catch(function() {});
      }
      return promise;
    }

    window.fetch = function(input, init) {
      var targetUrlStr = "";
      if (typeof input === "string") {
        targetUrlStr = input;
      } else if (input && typeof input === "object" && NativeURL && input instanceof NativeURL) {
        targetUrlStr = input.toString();
      } else if (input && typeof input === "object" && typeof input.url === "string") {
        targetUrlStr = input.url;
      }

      if (!targetUrlStr || /^(?:data|blob|about):/i.test(targetUrlStr.trim())) {
        return NativeFetch(input, init);
      }

      if (targetUrlStr.indexOf("/api/browser/session/") !== -1) {
        return NativeFetch(input, init);
      }

      var proxiedUrl = toProxy(targetUrlStr);
      if (typeof input === "string" || (NativeURL && input instanceof NativeURL)) {
        var nextInit = init ? Object.assign({}, init) : {};
        var mergedHdrs = buildMergedHeaders(null, init);
        nextInit.headers = mergedHdrs;
        nextInit.credentials = "omit";
        nextInit.mode = "cors";
        return trackFetchResponse(NativeFetch(proxiedUrl, nextInit));
      }

      // Request instance: clone safely instead of new Request(url, req) which throws on streamed/CORS requests
      var reqMethod = String((init && init.method) || input.method || "GET").toUpperCase();
      var reqHeaders = buildMergedHeaders(input, init);
      var reqInit = {
        method: reqMethod,
        headers: reqHeaders,
        credentials: "omit",
        mode: "cors",
        signal: (init && init.signal) || input.signal || undefined,
        cache: (init && init.cache) || input.cache || undefined,
        redirect: (init && init.redirect) || "follow"
      };
      if (reqMethod !== "GET" && reqMethod !== "HEAD") {
        if (init && init.body !== undefined) {
          reqInit.body = init.body;
          return trackFetchResponse(NativeFetch(proxiedUrl, reqInit));
        }
        if (input.body !== null && typeof input.clone === "function") {
          return trackFetchResponse(
            input.clone().arrayBuffer().then(function(buf) {
              if (buf && buf.byteLength > 0) reqInit.body = buf;
              return NativeFetch(proxiedUrl, reqInit);
            }).catch(function() {
              return NativeFetch(proxiedUrl, reqInit);
            })
          );
        }
      }
      return trackFetchResponse(NativeFetch(proxiedUrl, reqInit));
    };
  }

  // Patch XMLHttpRequest (force withCredentials=false so opaque sandbox CORS allows responses; cookies live server-side)
  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    try {
      Object.defineProperty(window.XMLHttpRequest.prototype, "withCredentials", {
        configurable: true,
        get: function() { return false; },
        set: function() {}
      });
    } catch (_wcErr) {}
    var origOpen = window.XMLHttpRequest.prototype.open;
    var origSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      var rawU = typeof url === "string" ? url : (url && typeof url === "object" && NativeURL && url instanceof NativeURL ? url.toString() : "");
      if (rawU) {
        this.__m2mRawUrl = rawU;
        args[1] = toProxy(rawU);
      }
      return origOpen.apply(this, args);
    };
    window.XMLHttpRequest.prototype.send = function() {
      var xhr = this;
      try {
        var openedU = typeof xhr.__m2mRawUrl === "string" ? xhr.__m2mRawUrl.trim() : "";
        var skipCookieHdr = !openedU || /^(?:data|blob|about):/i.test(openedU) || openedU.indexOf("/api/browser/session/") !== -1;
        if (!skipCookieHdr) {
          var pendingCk = getPendingCookieHeaderValue();
          if (pendingCk) {
            xhr.setRequestHeader("X-M2M-Client-Cookies", pendingCk);
          }
        }
      } catch (_hErr) {}
      try {
        xhr.addEventListener("readystatechange", function() {
          if (xhr.readyState >= 2) {
            try {
              syncCookiesFromHeader(xhr.getResponseHeader("X-M2M-Set-Cookies"));
              if (xhr.status === 401 && xhr.getResponseHeader("X-M2M-Session-Expired") === "1") {
                notifyParent({ type: "session_expired", url: BASE_URL });
              }
            } catch (_e) {}
          }
        });
      } catch (_e) {}
      return origSend.apply(this, arguments);
    };
  }

  // Patch sendBeacon
  if (NativeSendBeacon) {
    navigator.sendBeacon = function(url, data) {
      try { return NativeSendBeacon(toProxy(url), data); } catch (e) { return true; }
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
  patchUrlProp(window.HTMLSourceElement, "src");
  patchUrlProp(window.HTMLLinkElement, "href");
  patchUrlProp(window.HTMLAnchorElement, "href");
  patchUrlProp(window.HTMLFormElement, "action");

  // Capture link clicks (including <a download> & direct archive/document files) & GET/POST form submits
  var DOWNLOAD_EXT_RE = /\\.(pdf|zip|rar|7z|tar|gz|apk|exe|dmg|iso|msi|doc|docx|xls|xlsx|ppt|pptx|csv|epub)(\\?.*)?$/i;
  document.addEventListener("click", function(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!el) return;
    var rawHref = el.getAttribute("href") || "";
    if (!rawHref || rawHref.charAt(0) === "#") return;
    var absTarget = toAbs(rawHref);
    var hasDownloadAttr = el.hasAttribute("download");
    if (absTarget && (hasDownloadAttr || DOWNLOAD_EXT_RE.test(absTarget))) {
      ev.preventDefault();
      var suggested = (el.getAttribute("download") || "").trim();
      notifyParent({
        type: "download_file",
        url: absTarget,
        filename: suggested || ""
      });
      return;
    }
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
    flushClientCookies(true);
    storageFlushers.forEach(function(fn) { try { fn(true); } catch (_) {} });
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

const SAFE_BROWSING_TRACKER_PATTERNS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'scorecardresearch.com',
  'criteo.com',
  'criteo.net',
  'taboola.com',
  'outbrain.com',
  'adservice.google.',
  'hotjar.com',
  'connect.facebook.net/signals',
  'mc.yandex.ru/metrika',
  'amazon-adsystem.com',
  'pubmatic.com',
  'rubiconproject.com',
  'ads.twitter.com',
  'analytics.tiktok.com',
  'doubleverify.com',
  'moatads.com',
  'quantserve.com',
  'adnxs.com',
  'chartbeat.com',
  'newrelic.com',
];

function isTrackerUrlForSafeMode(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  return SAFE_BROWSING_TRACKER_PATTERNS.some((pat) => lower.includes(pat));
}

function rewriteHtmlDocument(params: {
  html: string;
  finalUrl: string;
  sessionId: string;
  sig: string;
  safeMode: boolean;
  nonHttpOnlyCookies: Array<[string, string]>;
  localStorageData: Record<string, string>;
  sessionStorageData: Record<string, string>;
  sessionRefreshed?: { sessionId: string; sig: string } | null;
  onTrackerBlocked?: (count: number) => void;
}): string {
  const {
    finalUrl,
    sessionId,
    sig,
    safeMode,
    nonHttpOnlyCookies,
    localStorageData,
    sessionStorageData,
    sessionRefreshed,
    onTrackerBlocked,
  } = params;
  let out = params.html;

  // Fast & Safe Browsing: strip known ad/tracker external scripts, iframes, and beacons
  if (safeMode) {
    let blockedHere = 0;
    out = out.replace(
      /<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>[\s\S]*?<\/script>/gi,
      (full, dq, sq, bare) => {
        const src = dq ?? sq ?? bare ?? '';
        if (src && isTrackerUrlForSafeMode(src)) {
          blockedHere += 1;
          return '';
        }
        return full;
      }
    );
    out = out.replace(
      /<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>[\s\S]*?<\/iframe>/gi,
      (full, dq, sq, bare) => {
        const src = dq ?? sq ?? bare ?? '';
        if (src && isTrackerUrlForSafeMode(src)) {
          blockedHere += 1;
          return '';
        }
        return full;
      }
    );
    out = out.replace(
      /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi,
      (full, dq, sq, bare) => {
        const src = dq ?? sq ?? bare ?? '';
        if (src && isTrackerUrlForSafeMode(src)) {
          blockedHere += 1;
          return '';
        }
        return full;
      }
    );
    if (blockedHere > 0 && onTrackerBlocked) {
      onTrackerBlocked(blockedHere);
    }
  }

  // Remove frame-blocking meta tags, existing <base> tags, and blocking crossorigin/integrity attrs on proxied scripts/links/media
  out = out
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?\s*(?:content-security-policy|content-security-policy-report-only|x-frame-options|cross-origin-embedder-policy|cross-origin-opener-policy|cross-origin-resource-policy)\s*["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/(<(?:script|link|img|video|audio|source|track)\b[^>]*?)\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '$1')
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

  // Rewrite ALL src / href / action / formaction / poster / data attributes per tag cleanly
  out = out.replace(
    /<(a|area|link|script|img|iframe|video|audio|source|track|embed|form|object|button|input)\b([^>]*)>/gi,
    (_full, tagName, attrs) => {
      const updatedAttrs = String(attrs).replace(
        /(\s)(href|src|action|formaction|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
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

  // Preserve proxy context & target URL for native GET <form> submissions (browsers strip query strings from action on GET)
  out = out.replace(/<form\b([^>]*)(?<!\/)>/gi, (full, attrs) => {
    const attrStr = String(attrs || '');
    const methodMatch = attrStr.match(/\bmethod\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const formMethod = (methodMatch?.[1] || methodMatch?.[2] || methodMatch?.[3] || 'GET').trim().toUpperCase();
    if (formMethod !== 'GET') return full;
    if (/__m2m_u/i.test(attrStr)) return full;

    let formTargetUrl = finalUrl;
    const actionMatch = attrStr.match(/\baction\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawAction = actionMatch?.[1] || actionMatch?.[2] || actionMatch?.[3] || '';
    if (rawAction && rawAction.includes('/api/browser/p?')) {
      try {
        const parsedAction = new URL(rawAction, 'https://proxy.local');
        const innerU = parsedAction.searchParams.get('u');
        if (innerU) formTargetUrl = innerU;
      } catch {
        // Keep finalUrl fallback
      }
    }
    const hiddenInputs =
      `<input type="hidden" name="__m2m_ctx" value="${escapeHtmlText(sessionId)}" />` +
      `<input type="hidden" name="__m2m_sig" value="${escapeHtmlText(sig)}" />` +
      `<input type="hidden" name="__m2m_u" value="${escapeHtmlText(formTargetUrl)}" />`;
    return `${full}${hiddenInputs}`;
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
    localStorageData,
    sessionStorageData,
    sessionRefreshed,
  });

  const viewportMeta = /<meta\b[^>]*\bname\s*=\s*["']?viewport["']?/i.test(out)
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';

  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (match) => `${match}\n${viewportMeta}${shim}`);
  } else if (/<html\b[^>]*>/i.test(out)) {
    out = out.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${viewportMeta}${shim}</head>`);
  } else {
    out = `${viewportMeta}${shim}\n${out}`;
  }

  return out;
}

function escapeHtmlText(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isGoogleSearchHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host.startsWith('mail.') ||
    host.startsWith('accounts.') ||
    host.startsWith('drive.') ||
    host.startsWith('docs.') ||
    host.startsWith('sheets.') ||
    host.startsWith('slides.') ||
    host.startsWith('calendar.') ||
    host.startsWith('meet.') ||
    host.startsWith('contacts.') ||
    host.startsWith('maps.') ||
    host.startsWith('photos.') ||
    host.startsWith('play.') ||
    host.startsWith('support.') ||
    host.startsWith('developers.') ||
    host.startsWith('apis.') ||
    host.startsWith('ogs.') ||
    host.startsWith('lh3.') ||
    host.startsWith('encrypted-tbn')
  ) {
    return false;
  }
  return /^(?:www\.|encrypted\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/i.test(host);
}

function extractGoogleSearchQuery(urlObj: URL, rawHtml?: string): string {
  const directQ = (urlObj.searchParams.get('q') || urlObj.searchParams.get('as_q') || '').trim();
  if (directQ) return directQ;
  const contRaw = urlObj.searchParams.get('continue') || urlObj.searchParams.get('url') || '';
  if (contRaw) {
    try {
      const parsedCont = new URL(contRaw, urlObj.origin);
      const contQ = (parsedCont.searchParams.get('q') || parsedCont.searchParams.get('as_q') || '').trim();
      if (contQ) return contQ;
    } catch {
      // ignore malformed continue URL
    }
  }
  if (rawHtml) {
    const continueMatch = rawHtml.match(/https?:\/\/(?:www\.)?google\.[^"'\s]+\/search\?[^"'\s]*\bq=([^&"'\s]+)/i);
    if (continueMatch?.[1]) {
      try {
        return decodeURIComponent(continueMatch[1].replace(/\+/g, ' ')).trim();
      } catch {
        return continueMatch[1].trim();
      }
    }
  }
  return '';
}

function isGoogleSearchChallengeOrErrorHtml(urlObj: URL, html: string): boolean {
  if (!isGoogleSearchHost(urlObj.hostname)) return false;
  const path = urlObj.pathname.toLowerCase();
  if (path.startsWith('/httpservice/retry/enablejs') || path.startsWith('/sorry')) {
    return true;
  }
  return (
    /having trouble accessing google search/i.test(html) ||
    /httpservice\/retry\/enablejs/i.test(html) ||
    /emsg=NCSR/i.test(html) ||
    /systems have detected unusual traffic/i.test(html) ||
    (path === '/search' && /var\s+g\s*=\s*['"]knitsail['"]/i.test(html))
  );
}

async function renderProxiedGoogleSearchHtml(params: {
  query: string;
  sessionId: string;
  sig: string;
  isDarkPref?: boolean;
}): Promise<string> {
  const cleanQuery = params.query.trim();
  const googleDirectUrl = cleanQuery
    ? `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`
    : 'https://www.google.com/';
  const searchFormProxyAction = buildProxyUrl(
    params.sessionId,
    params.sig,
    'https://www.google.com/search'
  );

  let payload: SearchResponsePayload | null = null;
  if (cleanQuery) {
    try {
      payload = await runAdvancedBrowserSearch({
        query: cleanQuery,
        engine: 'google',
        aiMode: false,
      });
    } catch {
      payload = null;
    }
  }

  const webResultsHtml = (payload?.webResults || [])
    .map((item) => {
      const proxiedHref = buildProxyUrl(params.sessionId, params.sig, item.url);
      return `<article class="result-card">
        <div class="result-meta">${escapeHtmlText(item.displayHost || item.url)}${item.publishedAt ? ` · ${escapeHtmlText(item.publishedAt)}` : ''}</div>
        <a class="result-title" href="${escapeHtmlText(proxiedHref)}">${escapeHtmlText(item.title)}</a>
        ${item.snippet ? `<p class="result-snippet">${escapeHtmlText(item.snippet)}</p>` : ''}
      </article>`;
    })
    .join('');

  const wikiHtml = payload?.wikipedia
    ? `<aside class="wiki-card">
        <div class="wiki-kicker">Wikipedia Knowledge Card</div>
        <h2><a href="${escapeHtmlText(buildProxyUrl(params.sessionId, params.sig, payload.wikipedia.url))}">${escapeHtmlText(payload.wikipedia.title)}</a></h2>
        ${payload.wikipedia.description ? `<div class="wiki-sub">${escapeHtmlText(payload.wikipedia.description)}</div>` : ''}
        <p>${escapeHtmlText(payload.wikipedia.extract)}</p>
      </aside>`
    : '';

  const newsHtml =
    payload?.newsResults && payload.newsResults.length > 0
      ? `<section class="news-section">
          <h3>Top News</h3>
          <div class="news-grid">
            ${payload.newsResults
              .slice(0, 4)
              .map((n) => {
                const proxiedHref = buildProxyUrl(params.sessionId, params.sig, n.url);
                return `<a class="news-item" href="${escapeHtmlText(proxiedHref)}">
                  <div class="news-host">${escapeHtmlText(n.displayHost)}${n.publishedAt ? ` · ${escapeHtmlText(n.publishedAt)}` : ''}</div>
                  <div class="news-title">${escapeHtmlText(n.title)}</div>
                </a>`;
              })
              .join('')}
          </div>
        </section>`
      : '';

  const videosHtml =
    payload?.videos && payload.videos.length > 0
      ? `<section class="videos-section">
          <h3>Videos</h3>
          <div class="video-grid">
            ${payload.videos
              .slice(0, 4)
              .map(
                (v) => `<a class="video-card" href="${escapeHtmlText(v.canonicalUrl)}" target="_blank" rel="noopener noreferrer">
                  <div class="video-title">${escapeHtmlText(v.title)}</div>
                  <div class="video-meta">${escapeHtmlText(v.channelName)}</div>
                </a>`
              )
              .join('')}
          </div>
        </section>`
      : '';

  const navNotifyScript = `<script>
    (function(){
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({
            __m2mBrowser: true,
            type: "nav",
            url: ${safeInlineJson(googleDirectUrl)},
            title: ${safeInlineJson(cleanQuery ? `${cleanQuery} - Google Search` : 'Google')}
          }, "*");
        }
      } catch (_e) {}
      var form = document.getElementById("m2m-google-search-form");
      if (form) {
        form.addEventListener("submit", function(ev) {
          ev.preventDefault();
          var input = document.getElementById("m2m-google-q");
          var q = input && input.value ? input.value.trim() : "";
          if (!q) return;
          var target = "https://www.google.com/search?q=" + encodeURIComponent(q);
          window.location.href = "/api/browser/p?ctx=" + encodeURIComponent(${safeInlineJson(params.sessionId)}) + "&sig=" + encodeURIComponent(${safeInlineJson(params.sig)}) + "&u=" + encodeURIComponent(target);
        });
      }
    })();
  </script>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtmlText(cleanQuery ? `${cleanQuery} - Google Search` : 'Google Search')}</title>
<style>
  :root { color-scheme: dark light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #101629; color: #e8ecf5; }
  a { color: #8ab4f8; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .topbar { position: sticky; top: 0; z-index: 10; background: #172038; border-bottom: 1px solid rgba(255,255,255,0.1); padding: 14px 18px; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .logo { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: #fff; white-space: nowrap; }
  .logo span.b { color: #4285F4; } .logo span.r { color: #EA4335; } .logo span.y { color: #FBBC05; } .logo span.g { color: #34A853; }
  .search-form { flex: 1; min-width: 220px; max-width: 680px; display: flex; gap: 8px; }
  .search-input { flex: 1; min-width: 0; padding: 10px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.16); background: #101629; color: #fff; font-size: 14px; outline: none; }
  .search-input:focus { border-color: #8055F7; }
  .search-btn { padding: 10px 18px; border-radius: 999px; border: 0; background: linear-gradient(135deg, #8055F7, #16C7DF); color: #fff; font-weight: 600; font-size: 13px; cursor: pointer; white-space: nowrap; }
  .ext-link { font-size: 12px; color: #a4adc2; border: 1px solid rgba(255,255,255,0.16); padding: 7px 12px; border-radius: 8px; white-space: nowrap; }
  .main { max-width: 920px; margin: 0 auto; padding: 20px 18px 48px; display: grid; gap: 18px; }
  .result-card { background: #172038; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 14px 16px; }
  .result-meta { font-size: 12px; color: #16C7DF; margin-bottom: 4px; word-break: break-all; }
  .result-title { font-size: 17px; font-weight: 600; display: inline-block; margin-bottom: 6px; color: #93c5fd; }
  .result-snippet { margin: 0; font-size: 13px; line-height: 1.55; color: #cbd5e1; }
  .wiki-card { background: #1b2542; border: 1px solid rgba(128,85,247,0.35); border-radius: 12px; padding: 16px; }
  .wiki-kicker { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #16C7DF; margin-bottom: 4px; }
  .wiki-card h2 { margin: 0 0 4px; font-size: 18px; }
  .wiki-sub { font-size: 12px; color: #a4adc2; margin-bottom: 8px; }
  .wiki-card p { margin: 0; font-size: 13px; line-height: 1.6; color: #e2e8f0; }
  .news-section h3, .videos-section h3 { margin: 0 0 10px; font-size: 14px; color: #fff; }
  .news-grid, .video-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  .news-item, .video-card { display: block; background: #172038; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 12px; }
  .news-host, .video-meta { font-size: 11px; color: #a4adc2; margin-bottom: 4px; }
  .news-title, .video-title { font-size: 13px; font-weight: 600; color: #e8ecf5; line-height: 1.4; }
  .empty-state { background: #172038; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 28px 20px; text-align: center; color: #cbd5e1; }
</style>
</head>
<body>
  <header class="topbar">
    <div class="logo"><span class="b">G</span><span class="r">o</span><span class="y">o</span><span class="b">g</span><span class="g">l</span><span class="r">e</span></div>
    <form id="m2m-google-search-form" class="search-form" action="${escapeHtmlText(searchFormProxyAction)}" method="GET">
      <input id="m2m-google-q" class="search-input" type="search" name="q" value="${escapeHtmlText(cleanQuery)}" placeholder="Search Google or enter a query..." autofocus />
      <button class="search-btn" type="submit">Search</button>
    </form>
    <a class="ext-link" href="${escapeHtmlText(googleDirectUrl)}" target="_blank" rel="noopener noreferrer">Open on google.com</a>
  </header>
  <main class="main">
    ${wikiHtml}
    ${webResultsHtml || (cleanQuery ? `<div class="empty-state"><p>No direct results matched <strong>${escapeHtmlText(cleanQuery)}</strong>. Try different search terms above or open directly on google.com.</p></div>` : `<div class="empty-state"><p>Enter a search query above to browse live Google search results inside M2M Browser.</p></div>`)}
    ${newsHtml}
    ${videosHtml}
  </main>
  ${navNotifyScript}
</body>
</html>`;
}

function renderBlockedOrErrorHtml(params: {
  title: string;
  message: string;
  targetUrl: string;
  statusCode?: number;
  notifyExpired?: boolean;
}): string {
  const safeTitle = params.title.replace(/[<>&"]/g, '');
  const safeMsg = params.message.replace(/[<>&"]/g, '');
  const safeUrl = params.targetUrl.replace(/[<>&"]/g, '');
  const recoveryScript = params.notifyExpired
    ? `<script>try{if(window.parent&&window.parent!==window){window.parent.postMessage({__m2mBrowser:true,type:"session_expired",url:${safeInlineJson(params.targetUrl)}},"*");}}catch(_e){}</script>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle}</title>
${recoveryScript}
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

function unwrapNestedProxyTarget(raw: string): string {
  let current = raw.trim();
  for (let depth = 0; depth < 3; depth++) {
    const idx = current.indexOf('/api/browser/p?');
    if (idx === -1) break;
    try {
      const parsed = new URL(current.slice(idx), 'https://proxy.local');
      const inner = (
        parsed.searchParams.get('u') ||
        parsed.searchParams.get('__m2m_u') ||
        parsed.searchParams.get('url') ||
        ''
      ).trim();
      if (!inner) break;
      current = inner;
    } catch {
      break;
    }
  }
  return current;
}

function renderQuickAddressPageHtml(sessionId: string, sig: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>M2M Browser — Quick Navigate</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #101629; color: #e8ecf5; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
  .panel { width: 100%; max-width: 560px; background: #172038; border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 19px; color: #fff; }
  p { margin: 0 0 16px; font-size: 13px; color: #a4adc2; line-height: 1.5; }
  .row { display: flex; gap: 8px; }
  input { flex: 1; min-width: 0; padding: 11px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.18); background: #101629; color: #fff; font-size: 14px; outline: none; }
  input:focus { border-color: #16C7DF; }
  button { padding: 11px 18px; border-radius: 10px; border: 0; background: linear-gradient(135deg, #8055F7, #16C7DF); color: #fff; font-weight: 600; font-size: 13px; cursor: pointer; }
  .links { margin-top: 16px; display: flex; flex-wrap: wrap; gap: 8px; }
  .links a { font-size: 12px; color: #93c5fd; text-decoration: none; padding: 6px 11px; border-radius: 999px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); }
</style>
</head>
<body>
  <div class="panel">
    <h1>Enter Website Address or Search</h1>
    <p>Type any web address (e.g. wikipedia.org, bbc.com) or search query to open a live page.</p>
    <form class="row" id="quick-nav-form">
      <input id="quick-nav-input" type="text" placeholder="Search Google or enter URL..." autofocus />
      <button type="submit">Go</button>
    </form>
    <div class="links">
      <a href="${escapeHtmlText(buildProxyUrl(sessionId, sig, 'https://www.google.com/search?q=top+world+news+today'))}">Live News</a>
      <a href="${escapeHtmlText(buildProxyUrl(sessionId, sig, 'https://en.wikipedia.org/wiki/Main_Page'))}">Wikipedia</a>
      <a href="${escapeHtmlText(buildProxyUrl(sessionId, sig, 'https://www.bbc.com/news'))}">BBC News</a>
    </div>
  </div>
  <script>
    document.getElementById("quick-nav-form").addEventListener("submit", function(ev) {
      ev.preventDefault();
      var val = (document.getElementById("quick-nav-input").value || "").trim();
      if (!val) return;
      var isUrl = /^https?:\\/\\//i.test(val) || (!/\\s/.test(val) && /^[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}([/:?#].*)?$/.test(val));
      var target = isUrl ? (/^https?:\\/\\//i.test(val) ? val : "https://" + val) : "https://www.google.com/search?q=" + encodeURIComponent(val);
      window.location.href = "/api/browser/p?ctx=" + encodeURIComponent(${safeInlineJson(sessionId)}) + "&sig=" + encodeURIComponent(${safeInlineJson(sig)}) + "&u=" + encodeURIComponent(target);
    });
  </script>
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

  let sessionId =
    (typeof req.query.ctx === 'string' && req.query.ctx.trim()) ||
    (typeof req.query.__m2m_ctx === 'string' && req.query.__m2m_ctx.trim()) ||
    '';
  let sig =
    (typeof req.query.sig === 'string' && req.query.sig.trim()) ||
    (typeof req.query.__m2m_sig === 'string' && req.query.__m2m_sig.trim()) ||
    '';
  const explicitU =
    (typeof req.query.u === 'string' && req.query.u.trim()) ||
    (typeof req.query.url === 'string' && req.query.url.trim()) ||
    '';
  const hiddenFormU =
    typeof req.query.__m2m_u === 'string' ? req.query.__m2m_u.trim() : '';

  let rawTarget = explicitU || hiddenFormU;
  let recoveredFromFormOrReferer = Boolean(!explicitU && hiddenFormU);

  const rawRefererHeader = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  if (!rawTarget && rawRefererHeader) {
    try {
      const refParsed = new URL(rawRefererHeader);
      const refU =
        refParsed.searchParams.get('u') ||
        refParsed.searchParams.get('__m2m_u') ||
        '';
      if (refU.trim()) {
        rawTarget = refU.trim();
        recoveredFromFormOrReferer = true;
      }
      if (!sessionId) sessionId = (refParsed.searchParams.get('ctx') || refParsed.searchParams.get('__m2m_ctx') || '').trim();
      if (!sig) sig = (refParsed.searchParams.get('sig') || refParsed.searchParams.get('__m2m_sig') || '').trim();
    } catch {
      // Ignore malformed Referer header
    }
  }

  if (rawTarget) {
    rawTarget = unwrapNestedProxyTarget(rawTarget);
  }

  // Fallback for direct GET search or empty address bar requests inside the proxy
  if (!rawTarget) {
    const querySearchTerm =
      (typeof req.query.q === 'string' && req.query.q.trim()) ||
      (typeof req.query.query === 'string' && req.query.query.trim()) ||
      (typeof req.query.search === 'string' && req.query.search.trim()) ||
      (typeof req.query.s === 'string' && req.query.s.trim()) ||
      (typeof req.query.wd === 'string' && req.query.wd.trim()) ||
      (typeof req.query.p === 'string' && req.query.p.trim()) ||
      (typeof req.query.text === 'string' && req.query.text.trim()) ||
      '';
    const fallbackSess =
      getOrValidateSession(sessionId, sig) ||
      (() => {
        const created = createBrowserProxySession(false, 'desktop', true);
        sessionId = created.sessionId;
        sig = created.sig;
        return getOrValidateSession(created.sessionId, created.sig);
      })();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    if (querySearchTerm && fallbackSess) {
      const html = await renderProxiedGoogleSearchHtml({
        query: querySearchTerm,
        sessionId: fallbackSess.id,
        sig,
      });
      res.status(200).type('html').send(html);
      return;
    }
    res
      .status(200)
      .type('html')
      .send(renderQuickAddressPageHtml(fallbackSess?.id || sessionId, sig));
    return;
  }

  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicHttpUrl(rawTarget);
    if (recoveredFromFormOrReferer && req.method.toUpperCase() === 'GET') {
      const reservedKeys = new Set([
        'ctx',
        'sig',
        'u',
        'url',
        '__m2m_ctx',
        '__m2m_sig',
        '__m2m_u',
        'safe',
        'ua',
      ]);
      for (const [key, val] of Object.entries(req.query)) {
        if (reservedKeys.has(key)) continue;
        if (typeof val === 'string') {
          currentUrl.searchParams.set(key, val);
        } else if (Array.isArray(val)) {
          currentUrl.searchParams.delete(key);
          for (const item of val) {
            if (typeof item === 'string') currentUrl.searchParams.append(key, item);
          }
        }
      }
    }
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

  const safeModeQuery = typeof req.query.safe === 'string' ? req.query.safe : '';
  let sess = getOrValidateSession(sessionId, sig);
  let activeSig = sig;
  let autoRecoveredSession: { sessionId: string; sig: string } | null = null;

  if (sess && (safeModeQuery === '0' || safeModeQuery === '1')) {
    sess.safeMode = safeModeQuery === '1';
  }

  if (!sess) {
    if (method === 'GET' || method === 'HEAD') {
      // Auto-recover expired/restarted server sessions transparently for GET page/asset loads
      const uaQuery = typeof req.query.ua === 'string' ? req.query.ua.trim().toLowerCase() : '';
      const clientUa = String(req.headers['user-agent'] || '').toLowerCase();
      const inferredUa: BrowserUserAgentMode =
        uaQuery === 'desktop'
          ? 'desktop'
          : uaQuery === 'mobile'
            ? 'mobile'
            : clientUa.includes('mobile') || clientUa.includes('android') || clientUa.includes('iphone')
              ? 'mobile'
              : 'desktop';
      const created = createBrowserProxySession(false, inferredUa, safeModeQuery !== '0');
      sess = getOrValidateSession(created.sessionId, created.sig);
      activeSig = created.sig;
      autoRecoveredSession = { sessionId: created.sessionId, sig: created.sig };
    }
    if (!sess) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'X-M2M-Session-Expired');
      res.setHeader('X-M2M-Session-Expired', '1');
      res
        .status(401)
        .type('html')
        .send(
          renderBlockedOrErrorHtml({
            title: 'Refreshing Browser Session...',
            message: 'Your browser session expired and is refreshing automatically.',
            targetUrl: currentUrl.toString(),
            notifyExpired: true,
          })
        );
      return;
    }
  }

  // Serve Google Search queries & retry/enablejs challenges via native live Google Search renderer
  // so the proxy iframe never hits Google's "If you're having trouble accessing Google Search" block page.
  if (method === 'GET' && isGoogleSearchHost(currentUrl.hostname)) {
    const pathLower = currentUrl.pathname.toLowerCase();
    const extractedQ = extractGoogleSearchQuery(currentUrl);
    if (
      (pathLower === '/search' && extractedQ) ||
      pathLower.startsWith('/httpservice/retry/enablejs') ||
      pathLower.startsWith('/sorry')
    ) {
      const searchHtml = await renderProxiedGoogleSearchHtml({
        query: extractedQ,
        sessionId: sess.id,
        sig: activeSig,
      });
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-M2M-Final-Url', currentUrl.toString());
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).type('html').send(searchHtml);
      return;
    }
  }

  // Merge any queued client-side JS cookies passed via header before sending upstream request
  const clientCookiesHdr = req.headers['x-m2m-client-cookies'];
  if (typeof clientCookiesHdr === 'string' && clientCookiesHdr.length > 0 && clientCookiesHdr.length <= 16384) {
    try {
      const parsedEntries = JSON.parse(clientCookiesHdr);
      if (Array.isArray(parsedEntries)) {
        mergeClientCookieEntries(sess, currentUrl, parsedEntries);
      }
    } catch {
      // Ignore malformed client cookie sync header
    }
  }

  // Extract raw body if present
  const bodyBuffer =
    method !== 'GET' && method !== 'HEAD' && Buffer.isBuffer(req.body) && req.body.length > 0
      ? req.body
      : undefined;

  const rawReferer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  let previousPageUrl = '';
  if (rawReferer) {
    try {
      const refParsed = new URL(rawReferer);
      const innerRef = refParsed.searchParams.get('u');
      if (innerRef && /^https?:\/\//i.test(innerRef)) {
        previousPageUrl = innerRef;
      }
    } catch {
      // ignore invalid referer
    }
  }

  let currentMethod = method;
  let currentBody = bodyBuffer;
  let upstreamRes: globalThis.Response | null = null;
  let anySetCookieReceived = false;

  try {
    for (let hop = 0; hop < 10; hop++) {
      const { header: cookieHeader } = buildCookieHeader(sess, currentUrl);
      const clientSecFetchDest =
        typeof req.headers['sec-fetch-dest'] === 'string'
          ? req.headers['sec-fetch-dest'].trim().toLowerCase()
          : '';
      const rawClientAccept =
        typeof req.headers.accept === 'string' ? req.headers.accept.trim() : '';
      const lowerPathname = currentUrl.pathname.toLowerCase();
      const looksLikeSubresourcePath =
        /\.(?:js|mjs|cjs|css|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|json|xml|wasm|mp4|webm|mp3|m4a|m3u8|ts|map)$/i.test(
          lowerPathname
        );
      const isHtmlDocRequest =
        clientSecFetchDest === 'document' ||
        clientSecFetchDest === 'iframe' ||
        clientSecFetchDest === 'frame' ||
        (!clientSecFetchDest &&
          !looksLikeSubresourcePath &&
          (rawClientAccept.includes('text/html') ||
            rawClientAccept.includes('application/xhtml+xml')));
      const reqAccept = rawClientAccept
        ? isHtmlDocRequest && rawClientAccept === '*/*'
          ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
          : rawClientAccept
        : isHtmlDocRequest
          ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
          : '*/*';
      const subresourceDest =
        clientSecFetchDest && clientSecFetchDest !== 'document' && clientSecFetchDest !== 'iframe'
          ? clientSecFetchDest
          : /\.(?:js|mjs|cjs)$/i.test(lowerPathname)
            ? 'script'
            : /\.css$/i.test(lowerPathname)
              ? 'style'
              : /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/i.test(lowerPathname)
                ? 'image'
                : /\.(?:woff2?|ttf|otf|eot)$/i.test(lowerPathname)
                  ? 'font'
                  : 'empty';
      const targetHost = currentUrl.hostname.toLowerCase();
      const requiresSecFetchHeaders =
        targetHost.endsWith('facebook.com') ||
        targetHost.endsWith('fb.com') ||
        targetHost.endsWith('fbcdn.net') ||
        targetHost.endsWith('messenger.com') ||
        targetHost.endsWith('instagram.com') ||
        targetHost.endsWith('cdninstagram.com') ||
        targetHost.endsWith('whatsapp.com') ||
        targetHost.endsWith('whatsapp.net') ||
        targetHost.endsWith('threads.net') ||
        targetHost.endsWith('google.com') ||
        targetHost.endsWith('youtube.com') ||
        targetHost.endsWith('youtu.be') ||
        targetHost.endsWith('tiktok.com') ||
        targetHost.endsWith('x.com') ||
        targetHost.endsWith('twitter.com') ||
        targetHost.endsWith('reddit.com') ||
        targetHost.endsWith('linkedin.com') ||
        targetHost.endsWith('github.com') ||
        targetHost.endsWith('wikipedia.org') ||
        targetHost.endsWith('microsoft.com') ||
        targetHost.endsWith('apple.com') ||
        targetHost.endsWith('openai.com') ||
        targetHost.endsWith('flipkart.com') ||
        targetHost.endsWith('flixcart.com') ||
        targetHost.includes('amazon.') ||
        targetHost.endsWith('media-amazon.com') ||
        targetHost.endsWith('ssl-images-amazon.com') ||
        targetHost.endsWith('awswaf.com');

      const forwardHeaders: Record<string, string> = {
        'User-Agent': sess.uaMode === 'mobile' ? MOBILE_UA : DESKTOP_UA,
        Accept: reqAccept,
        'Accept-Language':
          typeof req.headers['accept-language'] === 'string' && req.headers['accept-language']
            ? req.headers['accept-language']
            : 'en-IN,en-US;q=0.9,en;q=0.8',
        'Sec-CH-UA': '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"',
        'Sec-CH-UA-Mobile': sess.uaMode === 'mobile' ? '?1' : '?0',
        'Sec-CH-UA-Platform': sess.uaMode === 'mobile' ? '"Android"' : '"Windows"',
        ...(requiresSecFetchHeaders
          ? isHtmlDocRequest
            ? {
                'Sec-Fetch-Dest': 'document',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': hop === 0 ? 'none' : 'same-site',
                'Sec-Fetch-User': '?1',
                'Upgrade-Insecure-Requests': '1',
                'Cache-Control': 'max-age=0',
              }
            : {
                'Sec-Fetch-Dest': subresourceDest,
                'Sec-Fetch-Mode': subresourceDest === 'empty' ? 'cors' : 'no-cors',
                'Sec-Fetch-Site': 'same-site',
              }
          : {}),
      };

      if (cookieHeader) {
        forwardHeaders['Cookie'] = cookieHeader;
      }
      if (currentBody && typeof req.headers['content-type'] === 'string') {
        forwardHeaders['Content-Type'] = req.headers['content-type'];
      }
      const effectiveReferer = previousPageUrl || `${currentUrl.origin}/`;
      if (currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        forwardHeaders['Origin'] = currentUrl.origin;
        forwardHeaders['Referer'] = effectiveReferer;
      } else if (!isHtmlDocRequest || requiresSecFetchHeaders) {
        forwardHeaders['Referer'] = effectiveReferer;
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
      const timer = setTimeout(() => controller.abort(), 15000);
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
        anySetCookieReceived = true;
        parseAndStoreSetCookies(sess, currentUrl, setCookies);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        if (!location) break;
        previousPageUrl = currentUrl.toString();
        let resolvedNext = new URL(location, currentUrl).toString();
        // Bypass Facebook's Android-app-handoff interstitial so mobile web login renders cleanly inside browser
        if (/^https?:\/\/(?:m|mobile)\.facebook\.com\/unified\/login_via\/app/i.test(resolvedNext)) {
          resolvedNext = 'https://www.facebook.com/login/';
          previousPageUrl = 'https://www.facebook.com/';
          currentUrl = await assertSafePublicHttpUrl(resolvedNext);
          if (currentMethod === 'POST') {
            currentMethod = 'GET';
            currentBody = undefined;
          }
          // Avoid bouncing back if this hop already came from facebook.com/login
          if (hop >= 3) {
            upstreamRes = await fetch(currentUrl.toString(), {
              method: 'GET',
              headers: {
                ...forwardHeaders,
                'User-Agent': DESKTOP_UA,
                Referer: 'https://www.facebook.com/',
              },
            });
            const finalCookies = getSetCookiesFromHeaders(upstreamRes.headers);
            if (finalCookies.length > 0) parseAndStoreSetCookies(sess, currentUrl, finalCookies);
            break;
          }
          continue;
        }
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
    const wantsHtml =
      typeof req.headers.accept === 'string' && req.headers.accept.includes('text/html');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (!wantsHtml) {
      res.status(502).json({ error: msg });
      return;
    }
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

  if (upstreamRes.status === 204 || upstreamRes.status === 205 || upstreamRes.status === 304) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstreamRes.status).end();
    return;
  }

  const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
  const lowerType = contentType.toLowerCase();
  const upstreamDisposition = upstreamRes.headers.get('content-disposition') || '';
  const reqAcceptTop = String(req.headers.accept || '');
  const isTopDocNav =
    reqAcceptTop.includes('text/html') || reqAcceptTop.includes('application/xhtml+xml');
  const isDownloadableAttachment =
    upstreamDisposition.toLowerCase().includes('attachment') ||
    (isTopDocNav &&
      (lowerType.includes('application/pdf') ||
        lowerType.includes('application/zip') ||
        lowerType.includes('application/vnd.android.package-archive') ||
        lowerType.includes('application/octet-stream') ||
        lowerType.includes('application/x-msdownload') ||
        lowerType.includes('application/x-rar-compressed')));

  if (isTopDocNav && isDownloadableAttachment) {
    const fnameMatch = upstreamDisposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
    const derivedName =
      (fnameMatch && decodeURIComponent(fnameMatch[1]).replace(/[/\\<>:"|?*\r\n]/g, '_')) ||
      currentUrl.pathname.split('/').pop()?.split('?')[0] ||
      'download.bin';
    const downloadBridgeUrl = `/api/browser/download?ctx=${encodeURIComponent(sess.id)}&sig=${encodeURIComponent(activeSig)}&u=${encodeURIComponent(currentUrl.toString())}&filename=${encodeURIComponent(derivedName)}`;
    const safeUrlText = currentUrl.toString().replace(/[<>&"]/g, '');
    const safeNameText = derivedName.replace(/[<>&"]/g, '');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).type('html').send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Download ${safeNameText}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:32px 20px;display:flex;justify-content:center}.card{max-width:520px;width:100%;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:24px}h1{margin:0 0 8px;font-size:18px}p{margin:0 0 14px;font-size:13px;color:#cbd5e1}a.btn{display:inline-block;padding:10px 18px;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;font-size:13px;text-decoration:none}code{display:block;word-break:break-all;background:#0f172a;padding:8px 10px;border-radius:8px;font-size:11px;color:#94a3b8;margin-bottom:14px}</style>
<script>try{if(window.parent&&window.parent!==window){window.parent.postMessage({__m2mBrowser:true,type:"download_file",url:${safeInlineJson(currentUrl.toString())},filename:${safeInlineJson(derivedName)},mimeType:${safeInlineJson(contentType)}},"*");}}catch(_e){}</script>
</head>
<body><div class="card"><h1>Ready to Download</h1><p>${safeNameText}</p><code>${safeUrlText}</code><a class="btn" href="${downloadBridgeUrl}" download="${safeNameText}">Download File Now</a></div></body>
</html>`);
    return;
  }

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
  const isHtmlOrXml =
    lowerType.includes('text/html') || lowerType.includes('application/xhtml+xml');
  res.setHeader(
    'Cache-Control',
    !isHtmlOrXml && !anySetCookieReceived ? 'public, max-age=300' : 'no-store'
  );

  if (lowerType.includes('text/html') || lowerType.includes('application/xhtml+xml')) {
    const rawHtml = buf.toString('utf8');
    if (isGoogleSearchChallengeOrErrorHtml(currentUrl, rawHtml)) {
      const extractedQ = extractGoogleSearchQuery(currentUrl, rawHtml);
      const searchHtml = await renderProxiedGoogleSearchHtml({
        query: extractedQ,
        sessionId: sess.id,
        sig: activeSig,
      });
      res.status(200).type('html').send(searchHtml);
      return;
    }

    const rawTitleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const cleanedTitleText = (rawTitleMatch?.[1] || '')
      .replace(/&nbsp;|&#160;|\s+/gi, '')
      .trim();
    const isAwsWafChallenge =
      Boolean(upstreamRes.headers.get('x-amzn-waf-action')) ||
      (upstreamRes.status === 202 &&
        (rawHtml.includes('awswaf.com') ||
          rawHtml.includes('challenge.js') ||
          cleanedTitleText.length === 0)) ||
      (rawHtml.includes('awswaf.com') && cleanedTitleText.length === 0);
    const isBotBlockPage =
      isTopDocNav &&
      (isAwsWafChallenge ||
        ((upstreamRes.status === 403 || upstreamRes.status === 429 || upstreamRes.status === 503) &&
          (rawHtml.length < 40_000 ||
            /cf-browser-verification|just a moment|attention required|access denied|request blocked|you've been blocked|bot protection|akamai/i.test(
              rawHtml
            ))));

    if (isBotBlockPage) {
      const cleanHost = currentUrl.hostname.replace(/^www\./i, '');
      const safeHost = escapeHtmlText(cleanHost);
      const safeTargetHref = escapeHtmlText(currentUrl.toString());
      const safeNativeHref = escapeHtmlText(
        `m2mbrowser://open?url=${encodeURIComponent(currentUrl.toString())}`
      );
      const isAmazonRetailHost = /(?:^|\.)amazon\.(?:in|com|co\.uk|de|fr|it|es|ca|com\.au|co\.jp|sg|ae)$/i.test(
        cleanHost
      );
      const amazonOrigin = `${currentUrl.protocol}//www.${cleanHost.replace(/^www\./i, '')}`;
      const existingQuery = (
        currentUrl.searchParams.get('k') ||
        currentUrl.searchParams.get('field-keywords') ||
        currentUrl.searchParams.get('q') ||
        ''
      ).trim();
      const safeExistingQuery = escapeHtmlText(existingQuery);
      const isIndiaAmazon = /\.in$/i.test(cleanHost);
      const amazonBrandLabel = isIndiaAmazon ? 'Amazon India' : `Amazon (${cleanHost})`;
      const googleSearchHref = escapeHtmlText(
        `https://www.google.com/search?q=${encodeURIComponent(`site:${cleanHost}${existingQuery ? ` ${existingQuery}` : ''}`)}`
      );

      const amazonQuickLinks = isAmazonRetailHost
        ? [
            { label: "Today's Deals", path: '/deals' },
            { label: 'Best Sellers', path: '/gp/bestsellers' },
            { label: 'Mobiles', path: isIndiaAmazon ? '/mobile-phones/b/?node=1389401031' : '/s?k=smartphones' },
            { label: 'Electronics', path: isIndiaAmazon ? '/electronics/b/?node=976419031' : '/s?k=electronics' },
            { label: 'Fashion', path: isIndiaAmazon ? '/gp/browse.html?node=6648217031' : '/s?k=fashion' },
            { label: 'Home & Kitchen', path: isIndiaAmazon ? '/Home-Kitchen/b/?node=976442031' : '/s?k=home+kitchen' },
            { label: 'Your Orders', path: '/gp/css/order-history' },
            { label: 'Cart', path: '/gp/cart/view.html' },
            { label: 'Prime Video', path: '/gp/video/storefront' },
          ]
        : [];

      const amazonSectionHtml = isAmazonRetailHost
        ? `<form class="search-row" action="${escapeHtmlText(`${amazonOrigin}/s`)}" method="GET" target="_blank" rel="noopener noreferrer">
            <input class="search-input" type="search" name="k" value="${safeExistingQuery}" placeholder="Search products on ${escapeHtmlText(amazonBrandLabel)}..." aria-label="Search products on ${escapeHtmlText(amazonBrandLabel)}" />
            <button class="search-btn" type="submit">Search &#8599;</button>
          </form>
          <div class="chips">
            ${amazonQuickLinks
              .map(
                (item) =>
                  `<a class="chip" href="${escapeHtmlText(`${amazonOrigin}${item.path}`)}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(item.label)}</a>`
              )
              .join('')}
          </div>`
        : '';

      const primaryBtnLabel =
        isAmazonRetailHost && existingQuery
          ? `Open "${existingQuery.slice(0, 28)}" on ${cleanHost}`
          : `Open ${cleanHost} in New Tab`;

      res.setHeader('Cache-Control', 'no-store');
      res.status(200).type('html').send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtmlText(isAmazonRetailHost ? amazonBrandLabel : `Open ${cleanHost}`)}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:radial-gradient(circle at top,#182342,#0b1120 68%);color:#e8ecf5}
  .card{max-width:560px;width:100%;background:rgba(20,29,51,.96);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:30px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(22,199,223,.12);border:1px solid rgba(22,199,223,.3);color:#67e8f9;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin-bottom:12px}
  h1{margin:0 0 10px;font-size:22px;color:#fff;letter-spacing:-.01em}
  p{margin:0 0 18px;font-size:13px;line-height:1.6;color:#b8c3db}
  .search-row{display:flex;gap:8px;margin:0 0 14px}
  .search-input{flex:1;min-width:0;padding:11px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:#0c1222;color:#fff;font-size:13px;outline:none}
  .search-input:focus{border-color:#16c7df}
  .search-btn{padding:11px 16px;border-radius:12px;border:0;background:#ff9900;color:#111827;font-weight:800;font-size:13px;cursor:pointer;white-space:nowrap}
  .search-btn:hover{background:#ffad33}
  .chips{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;margin:0 0 20px}
  .chip{display:inline-flex;align-items:center;padding:6px 11px;border-radius:9px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);color:#dbe4f3;font-size:11.5px;font-weight:600;text-decoration:none}
  .chip:hover{background:rgba(255,255,255,.14);color:#fff}
  .actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px}
  .btn{display:inline-flex;align-items:center;justify-content:center;padding:11px 20px;border-radius:12px;background:linear-gradient(135deg,#8055f7,#16c7df);color:#fff;font-weight:700;font-size:13px;text-decoration:none;border:0;cursor:pointer}
  .btn-sec{display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:12px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;font-weight:600;font-size:12px;text-decoration:none;cursor:pointer}
  .btn-sec:hover{background:rgba(255,255,255,.13)}
  .host{margin-top:16px;font-size:11px;font-family:ui-monospace,monospace;color:#7e8da8;word-break:break-all}
  .tip{margin-top:12px;font-size:11.5px;color:#8fa0bd;line-height:1.5}
</style>
</head>
<body>
  <div class="card">
    <div class="badge">Direct Browser Required</div>
    <h1>${escapeHtmlText(isAmazonRetailHost ? `${amazonBrandLabel} — Open Directly` : `Open ${cleanHost} Directly`)}</h1>
    <p>${safeHost} requires direct browser verification (anti-bot firewall) and blocks cloud web-proxy frames. For full browsing, sign-in, cart, and checkout, launch it directly in a new tab${isAmazonRetailHost ? ' or search products below' : ''}.</p>
    ${amazonSectionHtml}
    <div class="actions">
      <a class="btn" href="${safeTargetHref}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(primaryBtnLabel)} &#8599;</a>
      <a class="btn-sec" href="${safeNativeHref}">M2M Native App</a>
      <a class="btn-sec" href="${googleSearchHref}" target="_blank" rel="noopener noreferrer">Search on Google</a>
      <button class="btn-sec" type="button" id="m2m-copy-url">Copy Link</button>
    </div>
    <div class="host">${safeTargetHref}</div>
    <div class="tip">Tip: In the standalone M2M Browser Android APK, sites like ${safeHost} connect directly from your device without a cloud proxy.</div>
  </div>
  <script>
    (function(){
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({
            __m2mBrowser: true,
            type: "nav",
            url: ${safeInlineJson(currentUrl.toString())},
            title: ${safeInlineJson(isAmazonRetailHost ? amazonBrandLabel : cleanHost)}
          }, "*");
        }
      } catch (_e) {}
      var btn = document.getElementById("m2m-copy-url");
      if (btn) {
        btn.addEventListener("click", function() {
          var target = ${safeInlineJson(currentUrl.toString())};
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(target).then(function() {
              btn.textContent = "Copied!";
              setTimeout(function() { btn.textContent = "Copy Link"; }, 1800);
            }).catch(function() {});
          }
        });
      }
    })();
  </script>
</body>
</html>`);
      return;
    }

    const localStorageData = sess.originStorage.get(currentUrl.origin) || {};
    const sessionStorageData = sess.sessionStorageMap.get(currentUrl.origin) || {};
    const rewrittenHtml = rewriteHtmlDocument({
      html: rawHtml,
      finalUrl: currentUrl.toString(),
      sessionId: sess.id,
      sig: activeSig,
      safeMode: sess.safeMode,
      nonHttpOnlyCookies: nonHttpOnlyPairs,
      localStorageData,
      sessionStorageData,
      sessionRefreshed: autoRecoveredSession,
      onTrackerBlocked: (count) => {
        sess.blockedTrackerCount += count;
      },
    });
    res.setHeader('X-M2M-Blocked-Count', String(sess.blockedTrackerCount));
    res.status(upstreamRes.status).send(rewrittenHtml);
    return;
  }

  if (lowerType.includes('text/css')) {
    const cssText = buf.toString('utf8');
    const rewrittenCss = rewriteCssText(cssText, currentUrl.toString(), sess.id, activeSig);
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

const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;

function sanitizeDownloadFilename(rawName: string, fallbackExt = ''): string {
  const cleaned = rawName
    .replace(/[\r\n\0"\\/:*?<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  if (cleaned && cleaned !== '.' && cleaned !== '..') {
    return cleaned;
  }
  return `m2m_download_${Date.now()}${fallbackExt}`;
}

function guessExtensionFromMime(contentType: string): string {
  const lower = contentType.toLowerCase();
  if (lower.includes('application/pdf')) return '.pdf';
  if (lower.includes('video/mp4')) return '.mp4';
  if (lower.includes('video/webm')) return '.webm';
  if (lower.includes('audio/mpeg')) return '.mp3';
  if (lower.includes('audio/mp4') || lower.includes('audio/aac')) return '.m4a';
  if (lower.includes('audio/wav')) return '.wav';
  if (lower.includes('application/zip')) return '.zip';
  if (lower.includes('application/vnd.android.package-archive')) return '.apk';
  if (lower.includes('image/png')) return '.png';
  if (lower.includes('image/jpeg')) return '.jpg';
  if (lower.includes('image/webp')) return '.webp';
  if (lower.includes('text/html')) return '.html';
  return '';
}

export async function handleBrowserDownloadRequest(req: Request, res: Response): Promise<void> {
  const rawTarget = typeof req.query.u === 'string' ? req.query.u.trim() : '';
  const sessionId = typeof req.query.ctx === 'string' ? req.query.ctx.trim() : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
  const requestedFilename = typeof req.query.filename === 'string' ? req.query.filename.trim() : '';

  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicHttpUrl(rawTarget);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked download URL.' });
    return;
  }

  const sess = sessionId && sig ? getOrValidateSession(sessionId, sig) : null;
  let upstreamRes: globalThis.Response | null = null;

  try {
    for (let hop = 0; hop < 6; hop++) {
      const headers: Record<string, string> = {
        'User-Agent': sess?.uaMode === 'desktop' ? DESKTOP_UA : MOBILE_UA,
        Accept: '*/*',
        Referer: `${currentUrl.origin}/`,
      };
      if (sess) {
        const { header: cookieHeader } = buildCookieHeader(sess, currentUrl);
        if (cookieHeader) headers['Cookie'] = cookieHeader;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        upstreamRes = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers,
        });
      } finally {
        clearTimeout(timer);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        if (!location) break;
        currentUrl = await assertSafePublicHttpUrl(new URL(location, currentUrl).toString());
        continue;
      }
      break;
    }
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Download connection failed.' });
    return;
  }

  if (!upstreamRes || !upstreamRes.ok) {
    res.status(upstreamRes?.status || 502).json({
      error: `Upstream server returned ${upstreamRes?.status || 502} for this download.`,
    });
    return;
  }

  const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
  const ext = guessExtensionFromMime(contentType);
  const urlPathName = decodeURIComponent(currentUrl.pathname.split('/').pop() || '');
  const upstreamDisp = upstreamRes.headers.get('content-disposition') || '';
  const dispMatch = upstreamDisp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const resolvedName = sanitizeDownloadFilename(
    requestedFilename || (dispMatch ? dispMatch[1] : '') || urlPathName || 'm2m_file',
    ext
  );
  const asciiFallback = resolvedName.replace(/[^\x20-\x7e]/g, '_') || `download${ext}`;

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(resolvedName)}`
  );
  const contentLen = upstreamRes.headers.get('content-length');
  if (contentLen && /^\d+$/.test(contentLen)) {
    res.setHeader('Content-Length', contentLen);
  }

  const reader = upstreamRes.body?.getReader();
  if (!reader) {
    res.status(200).end();
    return;
  }

  let streamedBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      streamedBytes += value.byteLength;
      if (streamedBytes > MAX_DOWNLOAD_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (!res.writableEnded) {
        const canContinue = res.write(Buffer.from(value));
        if (!canContinue) {
          await new Promise<void>((resolve) => res.once('drain', resolve));
        }
      }
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}
