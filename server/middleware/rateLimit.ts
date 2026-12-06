import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';

interface RateWindow {
  timestamps: number[];
}

const buckets = new Map<string, RateWindow>();

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  prefix: string;
}) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const identity = req.user?.uid || req.ip || 'anonymous';
    const key = `${options.prefix}:${identity}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const existing = buckets.get(key);
    const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
        retryAfterSeconds,
      });
      return;
    }

    recent.push(now);
    buckets.set(key, { timestamps: recent });

    // Opportunistic cleanup to keep memory bounded
    if (buckets.size > 5000) {
      for (const [k, win] of buckets.entries()) {
        if (win.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}
