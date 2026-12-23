import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { app } from './app.js';
import { APP_ROOT, DB_MODE, ensureDb } from './db.js';

const PORT = Number(process.env.PORT || 3001);

const distDir = path.join(APP_ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

await ensureDb();
app.listen(PORT, () => {
  console.log(`SpendCalculater API running at http://localhost:${PORT} (DB mode: ${DB_MODE})`);
});
