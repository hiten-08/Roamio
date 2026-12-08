import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import firebaseConfig from '../../firebase-applet-config.json';

export interface VerifiedCaller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export type TokenVerifier = (idToken: string) => Promise<VerifiedCaller>;

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedCaller;
}

function getAdminAuth() {
  if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured.');
  }
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
  return getAuth(app);
}

export const verifyFirebaseIdToken: TokenVerifier = async (idToken: string) => {
  const adminAuth = getAdminAuth();
  const decoded = await adminAuth.verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    emailVerified: Boolean(decoded.email_verified),
  };
};

export function createFirebaseAuthMiddleware(verifier: TokenVerifier = verifyFirebaseIdToken) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token || token.length > 8192) {
      res.status(401).json({ error: 'Invalid authorization header format.' });
      return;
    }

    try {
      const caller = await verifier(token);
      if (!caller.uid) {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }
      if (!caller.emailVerified) {
        res.status(403).json({ error: 'A verified Google account email is required.' });
        return;
      }
      req.authUser = caller;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token. Please sign in again.' });
    }
  };
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface SlidingWindowRateLimiter {
  consume: (key: string, nowMs?: number) => RateLimitResult;
  reset: () => void;
}

export function createSlidingWindowRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
}): SlidingWindowRateLimiter {
  const { windowMs, maxRequests, maxEntries = 5000 } = options;
  const buckets = new Map<string, number[]>();

  const pruneOld = (nowMs: number) => {
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of buckets.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, active);
      }
    }
    while (buckets.size > maxEntries) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  };

  return {
    consume(key: string, nowMs = Date.now()): RateLimitResult {
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);

      if (existing.length >= maxRequests) {
        const earliest = existing[0] ?? nowMs;
        const resetAtMs = earliest + windowMs;
        const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
        buckets.set(key, existing);
        return {
          allowed: false,
          limit: maxRequests,
          remaining: 0,
          resetAtMs,
          retryAfterSeconds,
        };
      }

      const updated = [...existing, nowMs];
      buckets.set(key, updated);
      if (buckets.size > maxEntries) {
        pruneOld(nowMs);
      }
      const resetAtMs = (updated[0] ?? nowMs) + windowMs;
      return {
        allowed: true,
        limit: maxRequests,
        remaining: Math.max(0, maxRequests - updated.length),
        resetAtMs,
        retryAfterSeconds: 0,
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

export function createRateLimitMiddleware(options: {
  perUserLimiter: SlidingWindowRateLimiter;
  globalLimiter: SlidingWindowRateLimiter;
  now?: () => number;
}) {
  const { perUserLimiter, globalLimiter, now = () => Date.now() } = options;

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const currentMs = now();
    const userKey = req.authUser?.uid ? `uid:${req.authUser.uid}` : `ip:${req.ip || 'unknown'}`;

    const userRes = perUserLimiter.consume(userKey, currentMs);
    res.setHeader('X-RateLimit-Limit', String(userRes.limit));
    res.setHeader('X-RateLimit-Remaining', String(userRes.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(userRes.resetAtMs / 1000)));

    if (!userRes.allowed) {
      res.setHeader('Retry-After', String(userRes.retryAfterSeconds));
      res.status(429).json({
        error: `Rate limit exceeded. Please wait ${userRes.retryAfterSeconds} seconds before trying again.`,
      });
      return;
    }

    const globalRes = globalLimiter.consume('global', currentMs);
    if (!globalRes.allowed) {
      res.setHeader('Retry-After', String(globalRes.retryAfterSeconds));
      res.status(429).json({
        error: 'AI concierge is temporarily busy across users. Please retry shortly.',
      });
      return;
    }

    next();
  };
}

export function createPreAuthIpRateLimitMiddleware(
  ipLimiter: SlidingWindowRateLimiter,
  now: () => number = () => Date.now()
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ipKey = `preauth:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const result = ipLimiter.consume(ipKey, now());
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({
        error: 'Too many requests from this network address. Please retry shortly.',
      });
      return;
    }
    next();
  };
}

export class GeminiTimeoutError extends Error {
  constructor(message = 'AI service request timed out.') {
    super(message);
    this.name = 'GeminiTimeoutError';
  }
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new GeminiTimeoutError());
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function sanitizePromptText(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function serializeUntrustedPromptJson(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export const StopInsightsRequestSchema = z.object({
  tripName: z.string().trim().min(1, 'Trip name is required.').max(120),
  stops: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Stop name cannot be empty.').max(120),
        notes: z.string().max(1000).optional().default(''),
      })
    )
    .min(1, 'At least one route stop is required.')
    .max(100),
  legs: z
    .array(
      z.object({
        from: z.string().trim().min(1).max(120),
        to: z.string().trim().min(1).max(120),
        travelMode: z.enum(['car', 'bus', 'train', 'flight', 'bike', 'walking']),
      })
    )
    .max(100)
    .optional()
    .default([]),
});

export const TripSummaryRequestSchema = z.object({
  tripName: z.string().trim().min(1, 'Trip name is required.').max(120),
  startDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Invalid start date format.')
    .optional()
    .default(''),
  endDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Invalid end date format.')
    .optional()
    .default(''),
  stopNames: z
    .array(z.string().trim().min(1, 'Stop name cannot be empty.').max(120))
    .min(1, 'At least one route stop is required.')
    .max(100),
  memberCount: z.number().int().min(1).max(200).optional().default(1),
  formattedTotalSpend: z.string().trim().min(1).max(64).optional().default('0'),
  topCategory: z.string().trim().min(1).max(40).optional().default('None yet'),
  status: z.enum(['active', 'closed']).optional().default('active'),
});

export const StopInsightsResponseSchema = z.object({
  stopGuides: z
    .array(
      z.object({
        stopName: z.string(),
        placesToVisit: z.array(z.string()).default([]),
        localFood: z.array(z.string()).default([]),
        quickTip: z.string().default(''),
      })
    )
    .default([]),
  legEstimates: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        travelMode: z.string(),
        estimatedDuration: z.string().default(''),
        transitTip: z.string().default(''),
      })
    )
    .default([]),
});

export function formatZodValidationError(error: z.ZodError) {
  return {
    error: 'Invalid request payload.',
    details: error.issues.slice(0, 5).map((issue) => ({
      path: issue.path.join('.') || 'body',
      message: issue.message,
    })),
  };
}
