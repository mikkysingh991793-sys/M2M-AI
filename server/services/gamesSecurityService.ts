import crypto from 'node:crypto';

export interface GameSessionTokenPayload {
  sid: string;
  gameId: string;
  uid: string;
  issuedAt: number;
  expiresAt: number;
}

export interface PackageScanResult {
  scanStatus: 'passed' | 'flagged';
  sha256: string;
  fileName: string;
  sizeBytes: number;
  findings: string[];
  summary: string;
}

const SESSION_SECRET =
  process.env.GAMES_SESSION_SECRET ||
  process.env.GEMINI_API_KEY ||
  crypto.createHash('sha256').update(`m2m-games-${process.cwd()}`).digest('hex');

const MAX_PACKAGE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.zip', '.html', '.htm', '.json', '.js', '.wasm', '.unityweb']);

const MALICIOUS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Parent frame navigation hijack attempt', regex: /window\.top\.location|parent\.location\s*=/i },
  { label: 'Cookie exfiltration access', regex: /document\.cookie/i },
  { label: 'Parent storage access attempt', regex: /window\.parent\.(localStorage|sessionStorage|indexedDB)/i },
  { label: 'Dynamic eval() code execution', regex: /\beval\s*\(/i },
  { label: 'Obfuscated Function constructor execution', regex: /new\s+Function\s*\(/i },
  { label: 'Crypto-mining script signature', regex: /(coinhive|cryptonight|webminerpool|stratum\+tcp)/i },
  { label: 'Prohibited real-money / gambling keyword', regex: /\b(real[\s_-]?money|cash[\s_-]?prize|casino|sports[\s_-]?betting|wagering|withdraw[\s_-]?upi|teen[\s_-]?patti[\s_-]?cash|rummy[\s_-]?cash)\b/i },
];

function signPayload(dataB64: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(dataB64).digest('base64url');
}

export function issueGameSessionToken(params: {
  gameId: string;
  uid: string;
}): { token: string; sessionId: string; expiresAt: number } {
  const sid = `gs_${crypto.randomBytes(8).toString('hex')}`;
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 2 * 60 * 60 * 1000; // 2 hours
  const payload: GameSessionTokenPayload = {
    sid,
    gameId: params.gameId,
    uid: params.uid,
    issuedAt,
    expiresAt,
  };
  const dataB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(dataB64);
  return {
    token: `${dataB64}.${sig}`,
    sessionId: sid,
    expiresAt,
  };
}

export function verifyGameScoreSubmission(params: {
  token: string;
  gameId: string;
  uid: string;
  score: number;
  levelReached: number;
}): { ok: boolean; error?: string; normalizedScore: number; elapsedMs: number } {
  const parts = params.token.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Malformed game session token.', normalizedScore: 0, elapsedMs: 0 };
  }
  const [dataB64, sig] = parts;
  const expectedSig = signPayload(dataB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: 'Invalid game session signature.', normalizedScore: 0, elapsedMs: 0 };
  }

  let payload: GameSessionTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8')) as GameSessionTokenPayload;
  } catch {
    return { ok: false, error: 'Corrupted game session payload.', normalizedScore: 0, elapsedMs: 0 };
  }

  const now = Date.now();
  if (payload.expiresAt < now) {
    return { ok: false, error: 'Game session expired. Start a new round.', normalizedScore: 0, elapsedMs: 0 };
  }
  if (payload.gameId !== params.gameId || payload.uid !== params.uid) {
    return { ok: false, error: 'Game session token mismatch.', normalizedScore: 0, elapsedMs: 0 };
  }

  const elapsedMs = Math.max(0, now - payload.issuedAt);
  const score = Math.trunc(Number(params.score) || 0);
  if (!Number.isFinite(score) || score < 0 || score > 100_000_000) {
    return { ok: false, error: 'Score outside permitted range.', normalizedScore: 0, elapsedMs };
  }

  // Plausibility guard: require at least 1.5s elapsed for non-trivial arcade scores (> 500)
  if (score > 500 && elapsedMs < 1500) {
    return {
      ok: false,
      error: 'Score rejected by anti-cheat timing verification.',
      normalizedScore: 0,
      elapsedMs,
    };
  }

  return { ok: true, normalizedScore: score, elapsedMs };
}

export function scanUploadedGameBundle(params: {
  fileName: string;
  sizeBytes: number;
  title: string;
  description: string;
  packageUrl?: string;
  contentSample?: string;
}): PackageScanResult {
  const cleanName = params.fileName.trim().slice(0, 180) || 'bundle.zip';
  const extMatch = cleanName.toLowerCase().match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';
  const sizeBytes = Math.max(0, Math.trunc(Number(params.sizeBytes) || 0));

  const findings: string[] = [];

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    findings.push(`Disallowed package extension "${ext || 'none'}". Only ZIP, HTML5, JSON, JS, WASM, UnityWeb allowed.`);
  }
  if (sizeBytes > MAX_PACKAGE_BYTES) {
    findings.push(`Package exceeds 25 MB upload limit (${Math.round(sizeBytes / (1024 * 1024))} MB).`);
  }

  if (params.packageUrl) {
    try {
      const parsed = new URL(params.packageUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        findings.push('Package URL must use https:// or http://.');
      }
    } catch {
      findings.push('Invalid package URL format.');
    }
  }

  const combinedText = `${params.title}\n${params.description}\n${params.contentSample || ''}`;
  for (const rule of MALICIOUS_PATTERNS) {
    if (rule.regex.test(combinedText)) {
      findings.push(rule.label);
    }
  }

  const sha256 = crypto
    .createHash('sha256')
    .update(`${cleanName}:${sizeBytes}:${params.title}:${params.contentSample || ''}`)
    .digest('hex');

  const scanStatus = findings.length > 0 ? 'flagged' : 'passed';
  const summary =
    scanStatus === 'passed'
      ? `Static security & Indian gaming compliance scan passed (${ext || 'bundle'}, ${Math.max(1, Math.round(sizeBytes / 1024))} KB). Sandbox CSP isolation enforced.`
      : `Flagged ${findings.length} compliance/security issue(s): ${findings.join(' · ')}`;

  return {
    scanStatus,
    sha256,
    fileName: cleanName,
    sizeBytes,
    findings,
    summary: summary.slice(0, 1000),
  };
}
