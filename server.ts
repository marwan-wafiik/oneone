import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSqliteApiApp } from './server/sqliteBackend';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || process.env.FRONTEND_PORT || 3000);
const FASTAPI_PORT = Number(process.env.PREVIEW_BACKEND_PORT || 8001);

let backendProc: ChildProcess | null = null;

function resolveRunnablePython(): string | null {
  const candidates = [
    path.resolve(__dirname, '.venv', 'bin', 'python'),
    path.resolve(__dirname, '.venv', 'Scripts', 'python.exe'),
    'python3',
    'python',
  ];
  for (const bin of candidates) {
    if (bin.includes(path.sep) && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ['-c', 'import fastapi, uvicorn, joblib, PIL'], {
      stdio: 'ignore',
      timeout: 3000,
    });
    if (probe.status === 0) return bin;
  }
  return null;
}

function proxyToFastAPI(req: express.Request, res: express.Response) {
  const options: http.RequestOptions = {
    hostname: '127.0.0.1',
    port: FASTAPI_PORT,
    path: req.originalUrl,
    method: req.method,
    headers: {
      ...req.headers,
      host: `127.0.0.1:${FASTAPI_PORT}`,
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({
        detail: {
          en: `FastAPI backend unavailable: ${err.message}`,
          ar: 'خدمة الخلفية غير متاحة حالياً.',
        },
      });
    }
  });

  req.pipe(proxyReq, { end: true });
}

async function waitForFastApiHealth(timeoutMs = 15000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(`http://127.0.0.1:${FASTAPI_PORT}/api/health`);
      if (resp.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

async function main() {
  const app = express();
  const pythonBin = resolveRunnablePython();
  let useFastApi = false;

  if (pythonBin) {
    console.log(`[SmartCity360] Detected Python FastAPI runtime (${pythonBin}); launching FastAPI on :${FASTAPI_PORT}`);
    backendProc = spawn(
      pythonBin,
      ['-m', 'uvicorn', 'app.backend.main:app', '--host', '127.0.0.1', '--port', String(FASTAPI_PORT)],
      {
        cwd: __dirname,
        env: {
          ...process.env,
          BACKEND_HOST: '127.0.0.1',
          BACKEND_PORT: String(FASTAPI_PORT),
          DEMO_MODE: process.env.DEMO_MODE ?? 'true',
        },
        stdio: 'inherit',
      }
    );
    useFastApi = await waitForFastApiHealth();
    if (!useFastApi) {
      console.warn('[SmartCity360] FastAPI did not become healthy in time; falling back to built-in Node SQLite API.');
      backendProc.kill('SIGTERM');
      backendProc = null;
    }
  }

  if (useFastApi) {
    app.use('/api', proxyToFastAPI);
    app.use('/uploads', proxyToFastAPI);
  } else {
    console.log('[SmartCity360] Running built-in Express + node:sqlite API backend on port', PORT);
    const { router, uploadDir } = createSqliteApiApp({
      rootDir: __dirname,
      demoMode: process.env.DEMO_MODE !== 'false',
    });
    app.use('/api', router);
    app.use('/uploads', express.static(uploadDir));
  }

  // Mount Vite middleware in dev or serve static dist/ in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SmartCity360] Server listening on http://0.0.0.0:${PORT}`);
  });

  const cleanup = () => {
    if (backendProc && !backendProc.killed) {
      backendProc.kill('SIGTERM');
    }
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

main();
