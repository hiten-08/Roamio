import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'tripsplit-server' });
  });

  // Non-financial AI travel suggestions per stop & leg
  app.post('/api/gemini/stop-insights', async (req: Request, res: Response) => {
    try {
      const { tripName, stops, legs } = req.body as {
        tripName?: string;
        stops?: Array<{ name: string; notes?: string }>;
        legs?: Array<{ from: string; to: string; travelMode: string }>;
      };

      if (!Array.isArray(stops) || stops.length === 0) {
        res.status(400).json({ error: 'At least one route stop is required.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = [
        `You are a concise, practical travel planner for a group trip named "${tripName || 'Group Trip'}".`,
        `Stops in order: ${stops.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}.`,
        legs && legs.length > 0
          ? `Route legs: ${legs.map((l) => `${l.from} to ${l.to} by ${l.travelMode}`).join('; ')}.`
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

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate travel insights.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  // Non-financial executive trip summary (uses pre-computed deterministic totals)
  app.post('/api/gemini/trip-summary', async (req: Request, res: Response) => {
    try {
      const {
        tripName,
        startDate,
        endDate,
        stopNames,
        memberCount,
        formattedTotalSpend,
        topCategory,
        status,
      } = req.body as {
        tripName?: string;
        startDate?: string;
        endDate?: string;
        stopNames?: string[];
        memberCount?: number;
        formattedTotalSpend?: string;
        topCategory?: string;
        status?: string;
      };

      if (!tripName || !Array.isArray(stopNames)) {
        res.status(400).json({ error: 'Trip name and stops are required.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = [
        `Write a crisp 3-sentence shareable summary for the group trip "${tripName}" (${startDate || ''} to ${endDate || ''}, status: ${status || 'active'}).`,
        `Route: ${stopNames.join(' -> ')}.`,
        `Travelers: ${memberCount ?? 1}. Total recorded spend: ${formattedTotalSpend || '0'}. Highest spending category: ${topCategory || 'N/A'}.`,
        'Use natural editorial prose without hashtags, emojis, or speculative financial numbers.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });

      res.json({ summary: (response.text ?? '').trim() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate trip summary.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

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

startServer().catch((err) => {
  console.error('Failed to start TripSplit server:', err);
  process.exit(1);
});
