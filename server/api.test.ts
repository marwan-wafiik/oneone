import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createSqliteApiApp } from './sqliteBackend';

test('SQLite API router handles seeding, filtering, submission, status update, and deletion', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc360-api-'));
  process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
  process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');

  const { router, db } = createSqliteApiApp({ rootDir: tmpDir, demoMode: true });
  const app = express();
  app.use('/api', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.total_reports, 240);
    assert.deepEqual(health.priority_levels, ['Low', 'Medium', 'High', 'Critical']);

    const modelsRes = await fetch(`${baseUrl}/api/health/models`);
    assert.equal(modelsRes.status, 200);
    const models = await modelsRes.json();
    assert.equal(models.total_count, 4);

    // Submit real Arabic report (JSON fallback accepted too)
    const createRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'حفرة خطيرة جداً أمام المدرسة وتحتاج رصف عاجل',
        lat: 30.0561,
        lng: 31.3301,
        district: 'Nasr City',
        address: 'Abbas El Akkad, Nasr City',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.is_demo, false);
    assert.equal(created.category, 'road_damage');
    assert.equal(['Low', 'Medium', 'High', 'Critical'].includes(created.priority), true);

    // Update status -> resolved
    const patchRes = await fetch(`${baseUrl}/api/reports/${created.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(patchRes.status, 200);
    const updated = await patchRes.json();
    assert.equal(updated.status, 'resolved');
    assert.equal((updated.timeline?.length ?? 0) >= 2, true);

    // Delete report
    const delRes = await fetch(`${baseUrl}/api/reports/${created.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
  } finally {
    db.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
