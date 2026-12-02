/**
 * Development / Node server for the Chennai Metro app.
 *  - Serves the React app (Vite middleware in dev, dist/ in production)
 *  - Proxies /api/ml/* to the Python crowd-model service (starting it if needed)
 *  - /api/coach/advise answers free-text questions with Gemini, grounded in the
 *    commuter's actual trip plan (only when GEMINI_API_KEY is set)
 *
 * When the Python service is unreachable the proxy answers 503. The web app then
 * uses the crowd-model predictions bundled at build time and says so in the UI.
 */
import express from 'express';
import compression from 'compression';
import path from 'path';
import { spawn } from 'child_process';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000';

app.use(compression());
app.use(express.json({ limit: '200kb' }));

async function checkMLHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${ML_SERVICE_URL}/api/ml/health`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

function startMLService() {
  const rootDir = path.resolve(process.cwd(), '..');
  const python = process.platform === 'win32' ? 'python' : 'python3';
  console.log(`[ML] Starting Python service: ${python} ml_service.py`);
  const child = spawn(python, [path.join(rootDir, 'ml_service.py')], { cwd: rootDir, stdio: 'inherit' });
  child.on('error', err => console.warn('[ML] Could not start the Python service:', err.message));
}

// ---------------------------------------------------------------------------
// Proxy to the Python crowd-model API
// ---------------------------------------------------------------------------
const ML_ROUTES: [method: 'get' | 'post', route: string, timeoutMs: number][] = [
  ['get', '/api/ml/health', 3000],
  ['get', '/api/ml/snapshot', 10000],
  ['get', '/api/ml/crowd-dna', 5000],
  ['post', '/api/ml/predict', 5000],
  ['post', '/api/ml/feedback', 5000],
  ['post', '/api/ml/retrain', 180000],
];

for (const [method, route, timeoutMs] of ML_ROUTES) {
  app[method](route, async (req, res) => {
    const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    try {
      const upstream = await fetch(`${ML_SERVICE_URL}${route}${query}`, {
        method: method.toUpperCase(),
        headers: { 'Content-Type': 'application/json' },
        body: method === 'post' ? JSON.stringify(req.body ?? {}) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch (err) {
      res.status(503).json({ error: 'Crowd-model service is not running', detail: (err as Error).message });
    }
  });
}

// ---------------------------------------------------------------------------
// Ask the trip assistant (Gemini, optional)
// ---------------------------------------------------------------------------
let aiClient: GoogleGenAI | null = null;
function getAIClient(): GoogleGenAI | null {
  if (!aiClient && process.env.GEMINI_API_KEY) aiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return aiClient;
}

app.get('/api/coach/status', (_req, res) => {
  res.json({ available: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/coach/advise', async (req, res) => {
  const ai = getAIClient();
  if (!ai) return res.status(503).json({ error: 'AI assistant is not configured (GEMINI_API_KEY is not set)' });
  const { question, context } = req.body ?? {};
  if (typeof question !== 'string' || !question.trim() || question.length > 500) {
    return res.status(400).json({ error: 'Ask a question of up to 500 characters' });
  }
  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: `Trip context (JSON, computed by the app):\n${JSON.stringify(context ?? {}, null, 1).slice(0, 12000)}\n\nCommuter question: ${question}`,
      config: {
        temperature: 0.2,
        systemInstruction:
          'You help commuters on Chennai Metro (CMRL). Answer in 2-4 short sentences. ' +
          'Use ONLY the facts in the trip context: train times, run numbers, fares, crowd estimates and coach loads. ' +
          'Crowd numbers are model predictions, so say "predicted" or "estimated". ' +
          'If the context does not contain the answer, say you do not know. Never invent trains, platforms or prices. ' +
          'If the question is in Tamil, answer in Tamil.',
      },
    });
    res.json({ answer: (response.text || '').trim(), source: 'gemini' });
  } catch (err) {
    console.warn('[Coach] Gemini request failed:', (err as Error).message);
    res.status(502).json({ error: 'The AI assistant could not answer right now' });
  }
});

async function start() {
  if (!(await checkMLHealth())) startMLService();
  else console.log(`[ML] Using running crowd-model service at ${ML_SERVICE_URL}`);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Hashed build files never change, so browsers may cache them for a year
    app.use('/assets', express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(PORT, '0.0.0.0', () => console.log(`Chennai Metro app running on http://localhost:${PORT}`));
}

start();
