import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  type AuthenticatedRequest,
  type TokenVerifier,
  StopInsightsRequestSchema,
  StopInsightsResponseSchema,
  TripSummaryRequestSchema,
  createFirebaseAuthMiddleware,
  createPreAuthIpRateLimitMiddleware,
  createRateLimitMiddleware,
  createSlidingWindowRateLimiter,
  formatZodValidationError,
  sanitizePromptText,
  verifyFirebaseIdToken,
} from './src/server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

export interface GeminiGateway {
  generateStopInsights: (input: {
    tripName: string;
    stops: Array<{ name: string; notes: string }>;
    legs: Array<{ from: string; to: string; travelMode: string }>;
  }) => Promise<unknown>;
  generateTripSummary: (input: {
    tripName: string;
    startDate: string;
    endDate: string;
    stopNames: string[];
    memberCount: number;
    formattedTotalSpend: string;
    topCategory: string;
    status: string;
  }) => Promise<string>;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_CONFIG_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createDefaultGeminiGateway(): GeminiGateway {
  return {
    async generateStopInsights({ tripName, stops, legs }) {
      const ai = getGeminiClient();
      const prompt = [
        `You are a concise, practical travel planner for a group trip named "${sanitizePromptText(tripName)}".`,
        `Stops in order: ${stops.map((s, i) => `${i + 1}. ${sanitizePromptText(s.name)}`).join(', ')}.`,
        legs.length > 0
          ? `Route legs: ${legs
              .map((l) => `${sanitizePromptText(l.from)} to ${sanitizePromptText(l.to)} by ${l.travelMode}`)
              .join('; ')}.`
          : '',
        'For each stop, provide 2 notable places to visit and 2 local food specialties.',
        'For each route leg, provide a realistic travel time estimate and 1 practical transit tip.',
        'Keep every item crisp and actionable. Do not include any prices or financial calculations.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              stopGuides: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stopName: { type: Type.STRING },
                    placesToVisit: { type: Type.ARRAY, items: { type: Type.STRING } },
                    localFood: { type: Type.ARRAY, items: { type: Type.STRING } },
                    quickTip: { type: Type.STRING },
                  },
                },
              },
              legEstimates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    from: { type: Type.STRING },
                    to: { type: Type.STRING },
                    travelMode: { type: Type.STRING },
                    estimatedDuration: { type: Type.STRING },
                    transitTip: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return StopInsightsResponseSchema.parse(parsed);
    },

    async generateTripSummary({
      tripName,
      startDate,
      endDate,
      stopNames,
      memberCount,
      formattedTotalSpend,
      topCategory,
      status,
    }) {
      const ai = getGeminiClient();
      const prompt = [
        `Write a crisp 3-sentence shareable summary for the group trip "${sanitizePromptText(tripName)}" (${startDate || 'unspecified'} to ${endDate || 'unspecified'}, status: ${status}).`,
        `Route: ${stopNames.map((n) => sanitizePromptText(n)).join(' -> ')}.`,
        `Travelers: ${memberCount}. Total recorded spend: ${sanitizePromptText(formattedTotalSpend)}. Highest spending category: ${sanitizePromptText(topCategory)}.`,
        'Use natural editorial prose without hashtags, emojis, or speculative financial numbers.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });

      return (response.text ?? '').trim();
    },
  };
}

export interface CreateAppOptions {
  verifyIdToken?: TokenVerifier;
  geminiGateway?: GeminiGateway;
  perUserMaxRequests?: number;
  globalMaxRequests?: number;
  preAuthIpMaxRequests?: number;
  rateLimitWindowMs?: number;
  now?: () => number;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '256kb' }));

  // Handle malformed JSON bodies safely without leaking parser internals
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'tripsplit-server' });
  });

  const windowMs = options.rateLimitWindowMs ?? 10 * 60 * 1000;
  const preAuthIpLimiter = createSlidingWindowRateLimiter({
    windowMs,
    maxRequests: options.preAuthIpMaxRequests ?? 60,
  });
  const perUserLimiter = createSlidingWindowRateLimiter({
    windowMs,
    maxRequests: options.perUserMaxRequests ?? 12,
  });
  const globalLimiter = createSlidingWindowRateLimiter({
    windowMs,
    maxRequests: options.globalMaxRequests ?? 60,
  });

  const preAuthMiddleware = createPreAuthIpRateLimitMiddleware(preAuthIpLimiter, options.now);
  const authMiddleware = createFirebaseAuthMiddleware(options.verifyIdToken ?? verifyFirebaseIdToken);
  const rateLimitMiddleware = createRateLimitMiddleware({
    perUserLimiter,
    globalLimiter,
    now: options.now,
  });
  const gateway = options.geminiGateway ?? createDefaultGeminiGateway();

  // Non-financial AI travel suggestions per stop & leg
  app.post(
    '/api/gemini/stop-insights',
    preAuthMiddleware,
    authMiddleware,
    rateLimitMiddleware,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsedBody = StopInsightsRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json(formatZodValidationError(parsedBody.error));
        return;
      }

      try {
        const result = await gateway.generateStopInsights(parsedBody.data);
        res.json(result);
      } catch (error) {
        const isMissingConfig = error instanceof Error && error.message === 'GEMINI_CONFIG_MISSING';
        if (isMissingConfig) {
          res.status(503).json({ error: 'AI Travel Concierge is not configured on this server.' });
          return;
        }
        console.error('Stop insights error for user:', req.authUser?.uid ?? 'unknown');
        res.status(502).json({ error: 'Unable to generate travel insights right now. Please try again.' });
      }
    }
  );

  // Non-financial executive trip summary (uses pre-computed deterministic totals)
  app.post(
    '/api/gemini/trip-summary',
    preAuthMiddleware,
    authMiddleware,
    rateLimitMiddleware,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsedBody = TripSummaryRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json(formatZodValidationError(parsedBody.error));
        return;
      }

      try {
        const summary = await gateway.generateTripSummary(parsedBody.data);
        res.json({ summary });
      } catch (error) {
        const isMissingConfig = error instanceof Error && error.message === 'GEMINI_CONFIG_MISSING';
        if (isMissingConfig) {
          res.status(503).json({ error: 'AI Trip Recap is not configured on this server.' });
          return;
        }
        console.error('Trip summary error for user:', req.authUser?.uid ?? 'unknown');
        res.status(502).json({ error: 'Unable to generate trip summary right now. Please try again.' });
      }
    }
  );

  // Catch-all safe API error handler
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err instanceof Error ? err.name : 'UnknownError');
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TripSplit server listening on http://0.0.0.0:${PORT}`);
  });
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint && !process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start TripSplit server:', err);
    process.exit(1);
  });
}
