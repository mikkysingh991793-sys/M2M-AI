import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  consumeApiKeyQuota,
  verifyUserApiKey,
  type VerifiedApiKey,
} from '../services/apiKeyService.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  authType?: 'firebase' | 'api_key';
  apiKey?: VerifiedApiKey;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  rawIdToken?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache = { certs: {}, expiresAt: 0 };

function loadFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      return parsed.projectId;
    }
  }
  return process.env.FIREBASE_PROJECT_ID || '';
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certCache.expiresAt && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase verification certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: now + maxAgeMs,
  };
  return certs;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export async function verifyFirebaseToken(token: string): Promise<AuthenticatedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authorization token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project configuration is missing on the server.');
  }

  const certs = await getGoogleCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Invalid or expired token key identifier.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const validSignature = verifier.verify(certPem, decodeBase64Url(signatureB64));
  if (!validSignature) {
    throw new Error('Token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Session token has expired. Please sign in again.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue timestamp.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token subject is missing.');
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    emailVerified: Boolean(payload.email_verified),
    name: payload.name,
    authType: 'firebase',
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please sign in to use M2M AI tools.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    const user = await verifyFirebaseToken(token);
    if (!user.emailVerified) {
      res.status(403).json({
        error: 'Please verify your email address before running AI tools.',
      });
      return;
    }
    req.user = user;
    req.rawIdToken = token;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication failed.';
    res.status(401).json({ error: message });
  }
}

function extractApiKeyFromRequest(req: Request): string | null {
  const xApiKey = req.headers['x-api-key'];
  if (typeof xApiKey === 'string' && xApiKey.trim().startsWith('m2m_live_')) {
    return xApiKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (candidate.startsWith('m2m_live_')) {
      return candidate;
    }
  }
  return null;
}

export function createAiAccessMiddleware(options?: { consumeQuota?: boolean }) {
  const shouldConsumeQuota = options?.consumeQuota !== false;

  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const apiKeyHeader = extractApiKeyFromRequest(req);
    if (apiKeyHeader) {
      try {
        const verified = verifyUserApiKey(apiKeyHeader);
        if (shouldConsumeQuota) {
          const quota = consumeApiKeyQuota(verified);
          if (!quota.allowed) {
            res.status(429).json({
              error: `Daily API key limit reached (${quota.dailyLimit} requests/day on the ${verified.plan.toUpperCase()} plan). Upgrade or renew in Plans & Billing.`,
              plan: verified.plan,
              quota,
            });
            return;
          }
        }
        req.user = {
          uid: verified.uid,
          email: '',
          emailVerified: true,
          authType: 'api_key',
          apiKey: verified,
        };
        next();
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid API key.';
        res.status(401).json({ error: message });
        return;
      }
    }

    await requireAuth(req, res, next);
  };
}

export const requireAiAccess = createAiAccessMiddleware({ consumeQuota: true });
export const requireAiAccessReadOnly = createAiAccessMiddleware({ consumeQuota: false });
