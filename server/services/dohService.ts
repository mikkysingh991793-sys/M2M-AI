import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http2 from 'node:http2';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import { assertSafePublicHttpUrl } from './webBrowserService.ts';

export type DohProviderId = 'cloudflare' | 'google' | 'quad9' | 'custom';
export type DohMode = 'auto' | 'manual';
export type DohFilteringPolicy = 'standard' | 'security_filtered';
export type DohHealthStatus = 'healthy' | 'degraded' | 'unreachable' | 'untested';

export interface DohProviderDefinition {
  id: Exclude<DohProviderId, 'custom'>;
  name: string;
  endpoint: string;
  protocol: 'rfc8484-wire' | 'dns-json';
  filtering: boolean;
  filteringLabel: string;
  dnssecAware: boolean;
  privacySummary: string;
  supportsJson: boolean;
  jsonEndpoint?: string;
}

export const OFFICIAL_DOH_PROVIDERS: Record<Exclude<DohProviderId, 'custom'>, DohProviderDefinition> = {
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare (1.1.1.1)',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    protocol: 'rfc8484-wire',
    filtering: false,
    filteringLabel: 'Non-filtering (no malware blocking)',
    dnssecAware: true,
    privacySummary: 'Public zero-cost resolver with RFC 8484 DoH and DNSSEC validation.',
    supportsJson: true,
    jsonEndpoint: 'https://cloudflare-dns.com/dns-query',
  },
  google: {
    id: 'google',
    name: 'Google Public DNS',
    endpoint: 'https://dns.google/dns-query',
    protocol: 'rfc8484-wire',
    filtering: false,
    filteringLabel: 'Non-filtering (no malware blocking)',
    dnssecAware: true,
    privacySummary: 'Global anycast RFC 8484 DoH resolver with DNSSEC validation.',
    supportsJson: true,
    jsonEndpoint: 'https://dns.google/resolve',
  },
  quad9: {
    id: 'quad9',
    name: 'Quad9 (9.9.9.9)',
    endpoint: 'https://dns.quad9.net/dns-query',
    protocol: 'rfc8484-wire',
    filtering: true,
    filteringLabel: 'Security-filtering (blocks known malicious domains)',
    dnssecAware: true,
    privacySummary: 'Threat-blocking RFC 8484 DoH resolver with strict DNSSEC validation.',
    supportsJson: false,
  },
};

export interface DohRecord {
  type: string;
  data: string;
  ttl: number;
}

export interface DohProviderHealthSnapshot {
  id: Exclude<DohProviderId, 'custom'>;
  name: string;
  endpoint: string;
  filtering: boolean;
  filteringLabel: string;
  dnssecAware: boolean;
  privacySummary: string;
  status: DohHealthStatus;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
}

export interface DohCacheStats {
  entries: number;
  maxEntries: number;
  hits: number;
  misses: number;
}

export interface DohResolutionResult {
  hostname: string;
  recordType: 'A' | 'AAAA' | 'CNAME';
  providerId: DohProviderId | 'system';
  providerName: string;
  endpoint: string;
  encrypted: boolean;
  filtering: boolean;
  dnssecValidated: boolean;
  rcode: number;
  rcodeLabel: string;
  latencyMs: number;
  fromCache: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  mode: DohMode;
  strictMode: boolean;
  records: DohRecord[];
  cacheStats: DohCacheStats;
  resolvedAt: string;
}

export interface DohQueryOptions {
  hostname: string;
  recordType?: 'A' | 'AAAA';
  enabled?: boolean;
  mode?: DohMode;
  provider?: DohProviderId;
  customEndpoint?: string;
  strictMode?: boolean;
  autoFilteringPolicy?: DohFilteringPolicy;
  bypassCache?: boolean;
}

const DNS_CACHE_MAX_ENTRIES = 500;
const DNS_CACHE_MIN_TTL_SEC = 30;
const DNS_CACHE_MAX_TTL_SEC = 3600;
const DOH_TIMEOUT_MS = 4500;
const DOH_MAX_RETRIES = 1;

interface CacheEntry {
  expiresAt: number;
  result: Omit<DohResolutionResult, 'fromCache' | 'cacheStats' | 'resolvedAt'>;
}

const dohCache = new Map<string, CacheEntry>();
let cacheHits = 0;
let cacheMisses = 0;

const providerHealth = new Map<Exclude<DohProviderId, 'custom'>, DohProviderHealthSnapshot>();

function initProviderHealth() {
  for (const def of Object.values(OFFICIAL_DOH_PROVIDERS)) {
    if (!providerHealth.has(def.id)) {
      providerHealth.set(def.id, {
        id: def.id,
        name: def.name,
        endpoint: def.endpoint,
        filtering: def.filtering,
        filteringLabel: def.filteringLabel,
        dnssecAware: def.dnssecAware,
        privacySummary: def.privacySummary,
        status: 'untested',
        lastLatencyMs: null,
        lastCheckedAt: null,
        lastError: null,
        consecutiveFailures: 0,
      });
    }
  }
}
initProviderHealth();

export function getDohCacheStats(): DohCacheStats {
  const now = Date.now();
  for (const [k, v] of dohCache.entries()) {
    if (v.expiresAt <= now) dohCache.delete(k);
  }
  return {
    entries: dohCache.size,
    maxEntries: DNS_CACHE_MAX_ENTRIES,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

export function clearDohCache(): DohCacheStats {
  dohCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
  return getDohCacheStats();
}

export function getDohProvidersOverview(): {
  providers: DohProviderHealthSnapshot[];
  cache: DohCacheStats;
  fallbackPolicyNote: string;
} {
  initProviderHealth();
  return {
    providers: Array.from(providerHealth.values()),
    cache: getDohCacheStats(),
    fallbackPolicyNote:
      'Security-filtering (Quad9) and non-filtering resolvers (Cloudflare, Google) are isolated and never used as uncontrolled cross-policy fallbacks.',
  };
}

function recordProviderSuccess(id: DohProviderId, latencyMs: number) {
  if (id === 'custom') return;
  const current = providerHealth.get(id);
  if (!current) return;
  current.status = latencyMs > 1200 ? 'degraded' : 'healthy';
  current.lastLatencyMs = Math.round(latencyMs);
  current.lastCheckedAt = new Date().toISOString();
  current.lastError = null;
  current.consecutiveFailures = 0;
}

function recordProviderFailure(id: DohProviderId, errorMessage: string) {
  if (id === 'custom') return;
  const current = providerHealth.get(id);
  if (!current) return;
  current.consecutiveFailures += 1;
  current.lastCheckedAt = new Date().toISOString();
  current.lastError = errorMessage.slice(0, 200);
  current.status = current.consecutiveFailures >= 2 ? 'unreachable' : 'degraded';
}

function rcodeToLabel(rcode: number): string {
  switch (rcode) {
    case 0:
      return 'NOERROR';
    case 1:
      return 'FORMERR';
    case 2:
      return 'SERVFAIL';
    case 3:
      return 'NXDOMAIN';
    case 4:
      return 'NOTIMP';
    case 5:
      return 'REFUSED';
    default:
      return `RCODE_${rcode}`;
  }
}

const PRIVATE_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa', '.lan', '.home'];

export function cleanDohHostname(rawHostname: string): string {
  let cleaned = rawHostname.trim().toLowerCase();
  if (!cleaned) {
    throw new Error('Please enter a valid public domain name (e.g., example.com).');
  }
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).hostname.toLowerCase();
    } catch {
      throw new Error('Invalid domain URL format.');
    }
  } else {
    cleaned = cleaned.split('/')[0]?.split('?')[0]?.split('#')[0] || '';
    // Remove explicit port if present on hostname
    if (!cleaned.includes(']') && cleaned.includes(':') && !net.isIPv6(cleaned)) {
      cleaned = cleaned.split(':')[0] || '';
    }
  }
  cleaned = cleaned.replace(/\.+$/, '');
  if (
    !cleaned ||
    cleaned.length > 253 ||
    cleaned === 'localhost' ||
    PRIVATE_SUFFIXES.some((s) => cleaned.endsWith(s)) ||
    net.isIP(cleaned) !== 0 ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(cleaned)
  ) {
    throw new Error('Please enter a valid public domain name (e.g., example.com).');
  }
  return cleaned;
}

export async function validateCustomDohEndpoint(rawEndpoint: string): Promise<string> {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('Enter a valid HTTPS DoH endpoint URL (for example, https://cloudflare-dns.com/dns-query).');
  }
  const parsed = await assertSafePublicHttpUrl(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom DoH endpoints must strictly use HTTPS (https://) to protect DNS privacy.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Custom DoH endpoint URLs cannot contain embedded credentials.');
  }
  return parsed.href;
}

/**
 * Encodes an RFC 1035 / RFC 8484 binary DNS query packet (with RD=1 and AD=1 for DNSSEC awareness).
 */
function encodeDnsWireQuery(hostname: string, qtype: 1 | 28): Buffer {
  const labels = hostname.split('.').filter(Boolean);
  let questionLen = 1; // null terminator
  for (const label of labels) {
    if (label.length > 63) {
      throw new Error('Domain label exceeds 63 bytes.');
    }
    questionLen += 1 + Buffer.byteLength(label, 'ascii');
  }
  questionLen += 4; // QTYPE (2) + QCLASS (2)

  const buf = Buffer.alloc(12 + questionLen);
  const id = crypto.randomInt(0, 65535);
  buf.writeUInt16BE(id, 0);
  // Flags: RD=1 (0x0100), AD=1 (0x0020) -> 0x0120
  buf.writeUInt16BE(0x0120, 2);
  buf.writeUInt16BE(1, 4); // QDCOUNT
  buf.writeUInt16BE(0, 6); // ANCOUNT
  buf.writeUInt16BE(0, 8); // NSCOUNT
  buf.writeUInt16BE(0, 10); // ARCOUNT

  let offset = 12;
  for (const label of labels) {
    const labelBytes = Buffer.from(label, 'ascii');
    buf.writeUInt8(labelBytes.length, offset++);
    labelBytes.copy(buf, offset);
    offset += labelBytes.length;
  }
  buf.writeUInt8(0, offset++);
  buf.writeUInt16BE(qtype, offset);
  offset += 2;
  buf.writeUInt16BE(1, offset); // QCLASS = IN
  return buf;
}

function readDnsName(buf: Buffer, startOffset: number): { name: string; nextOffset: number } {
  const labels: string[] = [];
  let offset = startOffset;
  let jumped = false;
  let endOffset = startOffset;
  let safety = 0;

  while (offset < buf.length && safety++ < 64) {
    const len = buf.readUInt8(offset);
    if (len === 0) {
      if (!jumped) endOffset = offset + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.length) {
        throw new Error('Malformed DNS compression pointer.');
      }
      const ptr = ((len & 0x3f) << 8) | buf.readUInt8(offset + 1);
      if (!jumped) endOffset = offset + 2;
      jumped = true;
      offset = ptr;
      continue;
    }
    if (offset + 1 + len > buf.length) {
      throw new Error('Malformed DNS label length.');
    }
    labels.push(buf.subarray(offset + 1, offset + 1 + len).toString('ascii'));
    offset += 1 + len;
    if (!jumped) endOffset = offset;
  }

  return { name: labels.join('.'), nextOffset: endOffset };
}

function formatIpv6(bytes: Buffer): string {
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    groups.push(bytes.readUInt16BE(i).toString(16));
  }
  return groups.join(':').replace(/(^|:)(0:){2,}/, '::');
}

function decodeDnsWireResponse(buf: Buffer): {
  rcode: number;
  ad: boolean;
  records: DohRecord[];
} {
  if (buf.length < 12) {
    throw new Error('Truncated DNS response packet.');
  }
  const flags = buf.readUInt16BE(2);
  const rcode = flags & 0x0f;
  const ad = Boolean(flags & 0x0020);
  const qdCount = buf.readUInt16BE(4);
  const anCount = buf.readUInt16BE(6);

  let offset = 12;
  for (let i = 0; i < qdCount; i++) {
    const qName = readDnsName(buf, offset);
    offset = qName.nextOffset + 4; // skip QTYPE + QCLASS
    if (offset > buf.length) {
      throw new Error('Malformed DNS question section.');
    }
  }

  const records: DohRecord[] = [];
  for (let i = 0; i < Math.min(anCount, 24); i++) {
    if (offset >= buf.length) break;
    const rrName = readDnsName(buf, offset);
    offset = rrName.nextOffset;
    if (offset + 10 > buf.length) break;
    const rtype = buf.readUInt16BE(offset);
    const ttl = buf.readUInt32BE(offset + 4);
    const rdlength = buf.readUInt16BE(offset + 8);
    offset += 10;
    if (offset + rdlength > buf.length) break;
    const rdata = buf.subarray(offset, offset + rdlength);

    if (rtype === 1 && rdlength === 4) {
      records.push({
        type: 'A',
        data: `${rdata[0]}.${rdata[1]}.${rdata[2]}.${rdata[3]}`,
        ttl,
      });
    } else if (rtype === 28 && rdlength === 16) {
      records.push({
        type: 'AAAA',
        data: formatIpv6(rdata),
        ttl,
      });
    } else if (rtype === 5) {
      const target = readDnsName(buf, offset);
      records.push({
        type: 'CNAME',
        data: target.name,
        ttl,
      });
    }
    offset += rdlength;
  }

  return { rcode, ad, records };
}

/**
 * Sends an RFC 8484 binary DNS-over-HTTPS POST over HTTP/2 with strict TLS verification.
 * Required by resolvers such as Quad9 (https://dns.quad9.net/dns-query), which reject HTTP/1.1 with 505.
 */
function sendHttp2DohPost(
  endpointUrl: string,
  wireQuery: Buffer,
  timeoutMs: number
): Promise<{ status: number; contentType: string; body: Buffer }> {
  const parsed = new URL(endpointUrl);
  const origin = parsed.origin;
  const reqPath = `${parsed.pathname}${parsed.search}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    const client = http2.connect(origin, {
      rejectUnauthorized: true,
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        client.destroy();
        reject(new Error(`HTTP/2 DoH request timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    const finish = (fn: () => void) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        client.close();
        fn();
      }
    };

    client.on('error', (err) => finish(() => reject(err)));

    const req = client.request({
      ':method': 'POST',
      ':path': reqPath,
      'content-type': 'application/dns-message',
      accept: 'application/dns-message',
      'content-length': wireQuery.length,
    });

    let status = 0;
    let contentType = '';
    const chunks: Buffer[] = [];

    req.on('response', (headers) => {
      status = Number(headers[':status'] || 0);
      contentType = String(headers['content-type'] || '').toLowerCase();
    });
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => {
      finish(() => resolve({ status, contentType, body: Buffer.concat(chunks) }));
    });
    req.on('error', (err) => {
      finish(() => reject(err));
    });

    req.write(wireQuery);
    req.end();
  });
}

async function querySingleDohEndpoint(params: {
  providerId: DohProviderId;
  providerName: string;
  endpoint: string;
  filtering: boolean;
  hostname: string;
  recordType: 'A' | 'AAAA';
  supportsJson: boolean;
  jsonEndpoint?: string;
}): Promise<{
  providerId: DohProviderId;
  providerName: string;
  endpoint: string;
  filtering: boolean;
  dnssecValidated: boolean;
  rcode: number;
  latencyMs: number;
  records: DohRecord[];
}> {
  const qtype: 1 | 28 = params.recordType === 'AAAA' ? 28 : 1;
  const started = performance.now();
  const wireQuery = encodeDnsWireQuery(params.hostname, qtype);

  // Prefer HTTP/2 RFC 8484 wire format (native compatibility with Quad9, Cloudflare, and Google)
  try {
    const h2 = await sendHttp2DohPost(params.endpoint, wireQuery, DOH_TIMEOUT_MS);
    if (h2.status >= 200 && h2.status < 300 && h2.body.length >= 12) {
      if (h2.contentType.includes('dns-message') || !h2.contentType.includes('json')) {
        const decoded = decodeDnsWireResponse(h2.body);
        const latencyMs = Math.max(1, Math.round(performance.now() - started));
        return {
          providerId: params.providerId,
          providerName: params.providerName,
          endpoint: params.endpoint,
          filtering: params.filtering,
          dnssecValidated: decoded.ad,
          rcode: decoded.rcode,
          latencyMs,
          records: decoded.records.slice(0, 12),
        };
      }
    }
    if (h2.status >= 400 && !params.supportsJson) {
      throw new Error(`HTTP ${h2.status} from ${params.providerName}`);
    }
  } catch (h2Err) {
    if (params.providerId === 'quad9') {
      throw h2Err instanceof Error ? h2Err : new Error(`HTTP/2 DoH failed for ${params.providerName}`);
    }
    // Fall through to HTTP/1.1 fetch for same provider only if HTTP/2 negotiation failed
  }

  // Fallback to HTTP/1.1 RFC 8484 wire format on the SAME endpoint (no redirects, strict TLS)
  const wireResp = await fetch(params.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/dns-message',
      Accept: 'application/dns-message',
    },
    body: new Uint8Array(wireQuery),
    redirect: 'manual',
    signal: AbortSignal.timeout(DOH_TIMEOUT_MS),
  });

  if (wireResp.ok) {
    const contentType = (wireResp.headers.get('content-type') || '').toLowerCase();
    const raw = Buffer.from(await wireResp.arrayBuffer());
    if (contentType.includes('dns-message') || (raw.length >= 12 && !contentType.includes('json'))) {
      const decoded = decodeDnsWireResponse(raw);
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      return {
        providerId: params.providerId,
        providerName: params.providerName,
        endpoint: params.endpoint,
        filtering: params.filtering,
        dnssecValidated: decoded.ad,
        rcode: decoded.rcode,
        latencyMs,
        records: decoded.records.slice(0, 12),
      };
    }
    if (contentType.includes('json')) {
      const json = JSON.parse(raw.toString('utf8')) as {
        Status?: number;
        AD?: boolean;
        Answer?: Array<{ type?: number; TTL?: number; data?: string }>;
      };
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      return {
        providerId: params.providerId,
        providerName: params.providerName,
        endpoint: params.endpoint,
        filtering: params.filtering,
        dnssecValidated: Boolean(json.AD),
        rcode: Number(json.Status ?? 0),
        latencyMs,
        records: (json.Answer || []).slice(0, 12).map((r) => ({
          type: r.type === 1 ? 'A' : r.type === 28 ? 'AAAA' : r.type === 5 ? 'CNAME' : String(r.type || 'DNS'),
          data: String(r.data || ''),
          ttl: Number(r.TTL || 60),
        })),
      };
    }
  }

  // Fallback ONLY to the same provider's official JSON endpoint (never switching providers silently)
  if (params.supportsJson && params.jsonEndpoint) {
    const jsonUrl = `${params.jsonEndpoint}?name=${encodeURIComponent(params.hostname)}&type=${params.recordType}&cd=false&do=true`;
    const jsonResp = await fetch(jsonUrl, {
      headers: { Accept: 'application/dns-json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(DOH_TIMEOUT_MS),
    });
    if (!jsonResp.ok) {
      throw new Error(`HTTP ${jsonResp.status} from ${params.providerName}`);
    }
    const json = (await jsonResp.json()) as {
      Status?: number;
      AD?: boolean;
      Answer?: Array<{ type?: number; TTL?: number; data?: string }>;
    };
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      providerId: params.providerId,
      providerName: params.providerName,
      endpoint: params.jsonEndpoint,
      filtering: params.filtering,
      dnssecValidated: Boolean(json.AD),
      rcode: Number(json.Status ?? 0),
      latencyMs,
      records: (json.Answer || []).slice(0, 12).map((r) => ({
        type: r.type === 1 ? 'A' : r.type === 28 ? 'AAAA' : r.type === 5 ? 'CNAME' : String(r.type || 'DNS'),
        data: String(r.data || ''),
        ttl: Number(r.TTL || 60),
      })),
    };
  }

  throw new Error(`HTTP ${wireResp.status} from ${params.providerName}`);
}

function selectAutoOrderedStandardProviders(): Array<Exclude<DohProviderId, 'custom'>> {
  const candidates: Array<Exclude<DohProviderId, 'custom'>> = ['cloudflare', 'google'];
  return candidates.sort((a, b) => {
    const ha = providerHealth.get(a);
    const hb = providerHealth.get(b);
    const score = (h?: DohProviderHealthSnapshot) => {
      if (!h) return 500;
      if (h.status === 'unreachable') return 10000;
      if (h.status === 'degraded') return 5000 + (h.lastLatencyMs ?? 1000);
      if (h.status === 'healthy') return h.lastLatencyMs ?? 100;
      return 300;
    };
    return score(ha) - score(hb);
  });
}

function storeInCache(
  key: string,
  entry: Omit<DohResolutionResult, 'fromCache' | 'cacheStats' | 'resolvedAt'>
) {
  const minTtl = entry.records.length > 0
    ? Math.min(...entry.records.map((r) => r.ttl || 60))
    : 60;
  const boundedSec = Math.max(DNS_CACHE_MIN_TTL_SEC, Math.min(DNS_CACHE_MAX_TTL_SEC, minTtl));
  if (dohCache.size >= DNS_CACHE_MAX_ENTRIES) {
    const firstKey = dohCache.keys().next().value;
    if (firstKey) dohCache.delete(firstKey);
  }
  dohCache.set(key, {
    expiresAt: Date.now() + boundedSec * 1000,
    result: entry,
  });
}

export async function resolveDohWithOptions(opts: DohQueryOptions): Promise<DohResolutionResult> {
  const hostname = cleanDohHostname(opts.hostname);
  const recordType: 'A' | 'AAAA' = opts.recordType === 'AAAA' ? 'AAAA' : 'A';
  const enabled = opts.enabled !== false;
  const mode: DohMode = opts.mode === 'manual' ? 'manual' : 'auto';
  const strictMode = opts.strictMode !== false;
  const autoFilteringPolicy: DohFilteringPolicy =
    opts.autoFilteringPolicy === 'security_filtered' ? 'security_filtered' : 'standard';

  // When user explicitly disables DoH (allowed only when strict mode is off or explicitly disabled)
  if (!enabled) {
    const started = performance.now();
    const addresses = recordType === 'AAAA'
      ? await dns.resolve6(hostname).catch(() => [])
      : await dns.resolve4(hostname).catch(() => []);
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      hostname,
      recordType,
      providerId: 'system',
      providerName: 'System / OS DNS (Unencrypted)',
      endpoint: 'system://os-resolver',
      encrypted: false,
      filtering: false,
      dnssecValidated: false,
      rcode: addresses.length > 0 ? 0 : 3,
      rcodeLabel: addresses.length > 0 ? 'NOERROR' : 'NXDOMAIN',
      latencyMs,
      fromCache: false,
      fallbackUsed: false,
      mode,
      strictMode: false,
      records: addresses.slice(0, 12).map((ip) => ({ type: recordType, data: ip, ttl: 60 })),
      cacheStats: getDohCacheStats(),
      resolvedAt: new Date().toISOString(),
    };
  }

  // Build strict candidate chain that NEVER mixes security-filtering with non-filtering resolvers
  type Candidate = {
    providerId: DohProviderId;
    providerName: string;
    endpoint: string;
    filtering: boolean;
    supportsJson: boolean;
    jsonEndpoint?: string;
  };

  let candidates: Candidate[] = [];
  if (mode === 'manual') {
    const selected = opts.provider || 'cloudflare';
    if (selected === 'custom') {
      const safeEndpoint = await validateCustomDohEndpoint(opts.customEndpoint || '');
      candidates = [
        {
          providerId: 'custom',
          providerName: `Custom DoH (${new URL(safeEndpoint).hostname})`,
          endpoint: safeEndpoint,
          filtering: false,
          supportsJson: false,
        },
      ];
    } else {
      const def = OFFICIAL_DOH_PROVIDERS[selected] || OFFICIAL_DOH_PROVIDERS.cloudflare;
      candidates = [
        {
          providerId: def.id,
          providerName: def.name,
          endpoint: def.endpoint,
          filtering: def.filtering,
          supportsJson: def.supportsJson,
          jsonEndpoint: def.jsonEndpoint,
        },
      ];
    }
  } else {
    // Automatic mode — respect filtering policy strictly
    if (autoFilteringPolicy === 'security_filtered') {
      const q9 = OFFICIAL_DOH_PROVIDERS.quad9;
      candidates = [
        {
          providerId: q9.id,
          providerName: q9.name,
          endpoint: q9.endpoint,
          filtering: q9.filtering,
          supportsJson: q9.supportsJson,
        },
      ];
    } else {
      // Only non-filtering resolvers may fail over to each other
      const ordered = selectAutoOrderedStandardProviders();
      candidates = ordered.map((id) => {
        const def = OFFICIAL_DOH_PROVIDERS[id];
        return {
          providerId: def.id,
          providerName: def.name,
          endpoint: def.endpoint,
          filtering: def.filtering,
          supportsJson: def.supportsJson,
          jsonEndpoint: def.jsonEndpoint,
        };
      });
    }
  }

  const cacheScope = mode === 'manual' ? candidates[0].endpoint : `auto:${autoFilteringPolicy}`;
  const cacheKey = `${cacheScope}|${recordType}|${hostname}`;
  if (!opts.bypassCache) {
    const cached = dohCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      cacheHits += 1;
      return {
        ...cached.result,
        fromCache: true,
        cacheStats: getDohCacheStats(),
        resolvedAt: new Date().toISOString(),
      };
    }
  }
  cacheMisses += 1;

  let lastErr = 'Unable to reach configured DoH resolver.';
  let primaryFailedReason: string | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    for (let attempt = 0; attempt <= DOH_MAX_RETRIES; attempt++) {
      try {
        const res = await querySingleDohEndpoint({
          ...cand,
          hostname,
          recordType,
        });
        recordProviderSuccess(cand.providerId, res.latencyMs);
        const payload: Omit<DohResolutionResult, 'fromCache' | 'cacheStats' | 'resolvedAt'> = {
          hostname,
          recordType,
          providerId: res.providerId,
          providerName: res.providerName,
          endpoint: res.endpoint,
          encrypted: true,
          filtering: res.filtering,
          dnssecValidated: res.dnssecValidated,
          rcode: res.rcode,
          rcodeLabel: rcodeToLabel(res.rcode),
          latencyMs: res.latencyMs,
          fallbackUsed: i > 0,
          fallbackReason: i > 0 ? primaryFailedReason : undefined,
          mode,
          strictMode,
          records: res.records,
        };
        storeInCache(cacheKey, payload);
        return {
          ...payload,
          fromCache: false,
          cacheStats: getDohCacheStats(),
          resolvedAt: new Date().toISOString(),
        };
      } catch (err) {
        lastErr = err instanceof Error ? err.message : 'DoH query failed.';
        recordProviderFailure(cand.providerId, lastErr);
        if (i === 0 && !primaryFailedReason) {
          primaryFailedReason = `${cand.providerName} failed: ${lastErr}`;
        }
      }
    }
  }

  // Strictly refuse to silently downgrade to unencrypted DNS when strictMode is enabled
  if (strictMode) {
    throw new Error(
      `Strict DoH blocked unencrypted fallback. ${lastErr} Check connectivity or switch resolvers in DNS Settings.`
    );
  }

  // Non-strict fallback to OS DNS with explicit disclosure
  const started = performance.now();
  const addresses = recordType === 'AAAA'
    ? await dns.resolve6(hostname).catch(() => [])
    : await dns.resolve4(hostname).catch(() => []);
  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  return {
    hostname,
    recordType,
    providerId: 'system',
    providerName: 'System / OS DNS (Fallback)',
    endpoint: 'system://os-resolver',
    encrypted: false,
    filtering: false,
    dnssecValidated: false,
    rcode: addresses.length > 0 ? 0 : 2,
    rcodeLabel: addresses.length > 0 ? 'NOERROR' : 'SERVFAIL',
    latencyMs,
    fromCache: false,
    fallbackUsed: true,
    fallbackReason: `Strict DoH disabled; fell back to OS DNS after: ${lastErr}`,
    mode,
    strictMode: false,
    records: addresses.slice(0, 12).map((ip) => ({ type: recordType, data: ip, ttl: 60 })),
    cacheStats: getDohCacheStats(),
    resolvedAt: new Date().toISOString(),
  };
}

/**
 * Probes all 3 official public DoH resolvers in parallel using real live DNS queries.
 * Returns actual measured RTT latencies and DNSSEC status without fabricating numbers.
 */
export async function probeAllOfficialDohProviders(
  testHost = 'example.com'
): Promise<{
  testHost: string;
  results: Array<{
    id: Exclude<DohProviderId, 'custom'>;
    name: string;
    endpoint: string;
    filtering: boolean;
    filteringLabel: string;
    status: DohHealthStatus;
    latencyMs: number | null;
    dnssecValidated: boolean;
    rcodeLabel: string | null;
    recordCount: number;
    error: string | null;
    checkedAt: string;
  }>;
  recommendedStandardProvider: 'cloudflare' | 'google' | null;
  cache: DohCacheStats;
  disclaimer: string;
}> {
  const hostname = cleanDohHostname(testHost);

  const defs = Object.values(OFFICIAL_DOH_PROVIDERS);
  const results = await Promise.all(
    defs.map(async (def) => {
      const checkedAt = new Date().toISOString();
      try {
        const res = await querySingleDohEndpoint({
          providerId: def.id,
          providerName: def.name,
          endpoint: def.endpoint,
          filtering: def.filtering,
          hostname,
          recordType: 'A',
          supportsJson: def.supportsJson,
          jsonEndpoint: def.jsonEndpoint,
        });
        recordProviderSuccess(def.id, res.latencyMs);
        return {
          id: def.id,
          name: def.name,
          endpoint: def.endpoint,
          filtering: def.filtering,
          filteringLabel: def.filteringLabel,
          status: (res.latencyMs > 1200 ? 'degraded' : 'healthy') as DohHealthStatus,
          latencyMs: res.latencyMs,
          dnssecValidated: res.dnssecValidated,
          rcodeLabel: rcodeToLabel(res.rcode),
          recordCount: res.records.length,
          error: null,
          checkedAt,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connection failed.';
        recordProviderFailure(def.id, msg);
        return {
          id: def.id,
          name: def.name,
          endpoint: def.endpoint,
          filtering: def.filtering,
          filteringLabel: def.filteringLabel,
          status: 'unreachable' as DohHealthStatus,
          latencyMs: null,
          dnssecValidated: false,
          rcodeLabel: null,
          recordCount: 0,
          error: msg,
          checkedAt,
        };
      }
    })
  );

  const healthyStandard = results
    .filter((r) => !r.filtering && r.status !== 'unreachable' && r.latencyMs !== null)
    .sort((a, b) => (a.latencyMs ?? 99999) - (b.latencyMs ?? 99999));

  return {
    testHost: hostname,
    results,
    recommendedStandardProvider: healthyStandard[0]?.id === 'google' ? 'google' : healthyStandard[0]?.id === 'cloudflare' ? 'cloudflare' : null,
    cache: getDohCacheStats(),
    disclaimer:
      'DNS lookup latency only measures domain name resolution from the server to the resolver. It does not predict total webpage loading speed or bypass regional/network restrictions.',
  };
}
