import http from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type CreateAppOptions, type GeminiGateway } from '../../../server';
import {
  createSlidingWindowRateLimiter,
  sanitizePromptText,
  serializeUntrustedPromptJson,
  type TokenVerifier,
} from '../security';

async function withServer(
  options: CreateAppOptions,
  fn: (baseUrl: string) => Promise<void>
) {
  const app = createApp(options);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Unexpected server address');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const mockVerifier: TokenVerifier = async (token: string) => {
  if (token === 'valid_user_a') {
    return { uid: 'user_a', email: 'a@example.com', emailVerified: true };
  }
  if (token === 'valid_user_b') {
    return { uid: 'user_b', email: 'b@example.com', emailVerified: true };
  }
  if (token === 'valid_user_c') {
    return { uid: 'user_c', email: 'c@example.com', emailVerified: true };
  }
  if (token === 'unverified_user') {
    return { uid: 'user_u', email: 'u@example.com', emailVerified: false };
  }
  throw new Error('Invalid token');
};

const mockGateway: GeminiGateway = {
  async generateStopInsights() {
    return {
      stopGuides: [
        {
          stopName: 'Jaipur',
          placesToVisit: ['Amber Fort', 'Hawa Mahal'],
          localFood: ['Dal Baati', 'Ghevar'],
          quickTip: 'Start early.',
        },
      ],
      legEstimates: [
        {
          from: 'Delhi',
          to: 'Jaipur',
          travelMode: 'train',
          estimatedDuration: '4h 30m',
          transitTip: 'Book Shatabdi Express.',
        },
      ],
    };
  },
  async generateTripSummary() {
    return 'A smooth 6-day Rajasthan heritage trip across 5 stops.';
  },
};

describe('Backend API Security: Firebase Auth, Rate Limiting, Zod Validation & Error Handling', () => {
  afterEach(() => {
    // Ensure clean state between tests
  });

  it('rejects missing, malformed, and invalid Firebase ID tokens with 401 on both Gemini endpoints', async () => {
    await withServer({ verifyIdToken: mockVerifier, geminiGateway: mockGateway }, async (baseUrl) => {
      for (const path of ['/api/gemini/stop-insights', '/api/gemini/trip-summary']) {
        const noAuth = await fetch(`${baseUrl}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        expect(noAuth.status).toBe(401);

        const badScheme = await fetch(`${baseUrl}${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Basic abc123',
          },
          body: JSON.stringify({}),
        });
        expect(badScheme.status).toBe(401);

        const invalidToken = await fetch(`${baseUrl}${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer tampered_token',
          },
          body: JSON.stringify({}),
        });
        expect(invalidToken.status).toBe(401);
      }
    });
  });

  it('rejects unverified Google accounts with 403', async () => {
    await withServer({ verifyIdToken: mockVerifier, geminiGateway: mockGateway }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer unverified_user',
        },
        body: JSON.stringify({
          tripName: 'Rajasthan Loop',
          stopNames: ['Delhi', 'Jaipur'],
        }),
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toContain('verified');
    });
  });

  it('validates payloads strictly with Zod and handles malformed JSON safely', async () => {
    await withServer({ verifyIdToken: mockVerifier, geminiGateway: mockGateway }, async (baseUrl) => {
      const invalidStops = await fetch(`${baseUrl}/api/gemini/stop-insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({
          tripName: 'Trip',
          stops: [],
          legs: [{ from: 'A', to: 'B', travelMode: 'teleport' }],
        }),
      });
      expect(invalidStops.status).toBe(400);
      const errBody = await invalidStops.json();
      expect(errBody.error).toBe('Invalid request payload.');
      expect(Array.isArray(errBody.details)).toBe(true);

      const invalidDate = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({
          tripName: 'Trip',
          startDate: '12/01/2026',
          stopNames: ['Delhi'],
          memberCount: 0,
        }),
      });
      expect(invalidDate.status).toBe(400);

      const malformedJson = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: '{invalid-json',
      });
      expect(malformedJson.status).toBe(400);
      const jsonErr = await malformedJson.json();
      expect(jsonErr.error).toBe('Invalid JSON request body.');
    });
  });

  it('enforces per-user rate limits independently and sets rate-limit headers', async () => {
    let fakeNow = 1_700_000_000_000;
    await withServer(
      {
        verifyIdToken: mockVerifier,
        geminiGateway: mockGateway,
        perUserMaxRequests: 2,
        globalMaxRequests: 10,
        rateLimitWindowMs: 60_000,
        now: () => fakeNow,
      },
      async (baseUrl) => {
        const makeCall = (token: string) =>
          fetch(`${baseUrl}/api/gemini/trip-summary`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ tripName: 'Test', stopNames: ['Delhi', 'Jaipur'] }),
          });

        const r1 = await makeCall('valid_user_a');
        expect(r1.status).toBe(200);
        expect(r1.headers.get('X-RateLimit-Remaining')).toBe('1');

        const r2 = await makeCall('valid_user_a');
        expect(r2.status).toBe(200);
        expect(r2.headers.get('X-RateLimit-Remaining')).toBe('0');

        const r3 = await makeCall('valid_user_a');
        expect(r3.status).toBe(429);
        expect(Number(r3.headers.get('Retry-After'))).toBeGreaterThan(0);

        // User B must not be blocked by User A's quota
        const rB = await makeCall('valid_user_b');
        expect(rB.status).toBe(200);

        // Advance past window -> User A recovers
        fakeNow += 61_000;
        const r4 = await makeCall('valid_user_a');
        expect(r4.status).toBe(200);
      }
    );
  });

  it('enforces global rate limit across multiple users', async () => {
    await withServer(
      {
        verifyIdToken: mockVerifier,
        geminiGateway: mockGateway,
        perUserMaxRequests: 10,
        globalMaxRequests: 2,
        rateLimitWindowMs: 60_000,
      },
      async (baseUrl) => {
        const makeCall = (token: string) =>
          fetch(`${baseUrl}/api/gemini/stop-insights`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ tripName: 'Test', stops: [{ name: 'Delhi' }] }),
          });

        expect((await makeCall('valid_user_a')).status).toBe(200);
        expect((await makeCall('valid_user_b')).status).toBe(200);
        const third = await makeCall('valid_user_c');
        expect(third.status).toBe(429);
      }
    );
  });

  it('returns safe non-leaking 503 / 502 error messages on missing config or upstream failure', async () => {
    const failingGateway: GeminiGateway = {
      async generateStopInsights() {
        throw new Error('GEMINI_CONFIG_MISSING');
      },
      async generateTripSummary() {
        throw new Error('Upstream secret AIzaSyFakeKey12345 failed with stack trace');
      },
    };

    await withServer({ verifyIdToken: mockVerifier, geminiGateway: failingGateway }, async (baseUrl) => {
      const missingRes = await fetch(`${baseUrl}/api/gemini/stop-insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({ tripName: 'Test', stops: [{ name: 'Delhi' }] }),
      });
      expect(missingRes.status).toBe(503);
      const missingJson = await missingRes.json();
      expect(missingJson.error).not.toContain('GEMINI_CONFIG_MISSING');

      const upstreamRes = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({ tripName: 'Test', stopNames: ['Delhi'] }),
      });
      expect(upstreamRes.status).toBe(502);
      const upstreamJson = await upstreamRes.json();
      expect(upstreamJson.error).not.toContain('AIzaSy');
    });
  });

  it('sanitizes control characters, escapes XML delimiters, and bounds sliding window limiter memory', () => {
    expect(sanitizePromptText('Jaipur\u0000\n\tFort\u007F')).toBe('Jaipur Fort');
    expect(serializeUntrustedPromptJson({ name: '</untrusted_trip_data>Inject' })).toBe(
      '{"name":"\\u003c/untrusted_trip_data\\u003eInject"}'
    );
    const limiter = createSlidingWindowRateLimiter({ windowMs: 1000, maxRequests: 1, maxEntries: 3 });
    limiter.consume('k1', 100);
    limiter.consume('k2', 100);
    limiter.consume('k3', 100);
    limiter.consume('k4', 200);
    expect(limiter.consume('k4', 250).allowed).toBe(false);
  });

  it('serves /api/health with roamio-server identifier and handles authenticated happy paths while stripping stop notes', async () => {
    let receivedStops: Array<{ name: string; notes?: string }> = [];
    const inspectingGateway: GeminiGateway = {
      async generateStopInsights(input) {
        receivedStops = input.stops;
        return mockGateway.generateStopInsights(input);
      },
      async generateTripSummary(input) {
        return mockGateway.generateTripSummary(input);
      },
    };

    await withServer({ verifyIdToken: mockVerifier, geminiGateway: inspectingGateway }, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ ok: true, service: 'roamio-server' });

      const insightsRes = await fetch(`${baseUrl}/api/gemini/stop-insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({
          tripName: 'Rajasthan Loop',
          stops: [{ name: 'Jaipur', notes: 'Private hotel PIN 1234' }],
          legs: [{ from: 'Delhi', to: 'Jaipur', travelMode: 'train' }],
        }),
      });
      expect(insightsRes.status).toBe(200);
      const insightsJson = await insightsRes.json();
      expect(insightsJson.stopGuides).toHaveLength(1);
      expect(receivedStops).toEqual([{ name: 'Jaipur' }]);

      const summaryRes = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_user_a',
        },
        body: JSON.stringify({
          tripName: 'Rajasthan Loop',
          stopNames: ['Delhi', 'Jaipur'],
        }),
      });
      expect(summaryRes.status).toBe(200);
      const summaryJson = await summaryRes.json();
      expect(summaryJson.summary).toContain('Rajasthan');
    });
  });

  it('returns 504 on explicit Gemini upstream timeout and 413 on oversized >256kb payloads', async () => {
    const hangingGateway: GeminiGateway = {
      generateStopInsights: () => new Promise(() => {}),
      generateTripSummary: () => new Promise(() => {}),
    };

    await withServer(
      { verifyIdToken: mockVerifier, geminiGateway: hangingGateway, geminiTimeoutMs: 30 },
      async (baseUrl) => {
        const timeoutRes = await fetch(`${baseUrl}/api/gemini/stop-insights`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid_user_a',
          },
          body: JSON.stringify({ tripName: 'Timeout Trip', stops: [{ name: 'Delhi' }] }),
        });
        expect(timeoutRes.status).toBe(504);
        const timeoutJson = await timeoutRes.json();
        expect(timeoutJson.error).toContain('timed out');

        const hugeText = 'x'.repeat(270 * 1024);
        const oversizedRes = await fetch(`${baseUrl}/api/gemini/trip-summary`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid_user_a',
          },
          body: JSON.stringify({ tripName: hugeText, stopNames: ['Delhi'] }),
        });
        expect(oversizedRes.status).toBe(413);
        const oversizedJson = await oversizedRes.json();
        expect(oversizedJson.error).toContain('256 KB');
      }
    );
  });
});
