import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {spawn, ChildProcess} from 'child_process';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, 'app', 'frontend');
const PORT = Number(process.env.PORT || 3000);
const BACKEND_PORT = Number(process.env.PREVIEW_BACKEND_PORT || 8001);

let backendProc: ChildProcess | null = null;

function startPythonBackend() {
  const venvPy = path.resolve(__dirname, '.venv', 'bin', 'python');
  const pythonBin = fs.existsSync(venvPy) ? venvPy : 'python3';
  const env = {
    ...process.env,
    BACKEND_HOST: '127.0.0.1',
    BACKEND_PORT: String(BACKEND_PORT),
    DEMO_MODE: process.env.DEMO_MODE ?? 'true',
  };
  backendProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.backend.main:app', '--host', '127.0.0.1', '--port', String(BACKEND_PORT)],
    {cwd: __dirname, env, stdio: 'inherit'}
  );
  backendProc.on('exit', (code) => {
    console.log(`[SmartCity360] FastAPI backend exited with code ${code}`);
  });
}

function proxyToBackend(req: express.Request, res: express.Response) {
  const options: http.RequestOptions = {
    hostname: '127.0.0.1',
    port: BACKEND_PORT,
    path: req.originalUrl,
    method: req.method,
    headers: {
      ...req.headers,
      host: `127.0.0.1:${BACKEND_PORT}`,
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
    proxyRes.pipe(res, {end: true});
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

  req.pipe(proxyReq, {end: true});
}

async function main() {
  startPythonBackend();

  const app = express();
  app.use('/api', proxyToBackend);
  app.use('/uploads', proxyToBackend);
  app.use(express.static(FRONTEND_DIR));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SmartCity360] Preview server listening on http://0.0.0.0:${PORT}`);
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
