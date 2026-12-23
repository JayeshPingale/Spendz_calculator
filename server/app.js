import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  DB_MODE,
  ensureDb,
  getUserCount,
  getUserByEmail,
  getUserById,
  getRawUserById,
  changeUserPassword,
  listUsers,
  createUser,
  updateUser,
  syncAllMemberNamesToExpenses,
  getActiveBatch,
  listBatches,
  softResetActiveBatch,
  restoreBatch,
  saveReceiptFile,
  getReceiptFileById,
  checkDuplicateExpense,
  listExpenses,
  listDeletedExpenses,
  createExpense,
  updateExpense,
  softDeleteExpense,
  restoreExpense,
  listAuditLogs,
  getAllSettingsMap,
  setSetting,
  getGeminiApiKey,
  summarizeExpenses,
  addAuditLog,
} from './db.js';
import {
  verifyPassword,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  requireAdmin,
  maskSecret,
} from './auth.js';
import { scanReceiptBuffer, sha256Buffer } from './scanner.js';
import {
  generateSingleSheetExcel,
  generatePdfReport,
  generateWhatsAppMessage,
} from './exports.js';

export const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '6mb' }));

// Memory storage for Vercel Serverless compatibility (max 4 MB per file)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(pdf|jpg|jpeg|png)$/i.test(file.originalname || '');
    if (!ok) return cb(new Error('Only PDF, JPG, JPEG, and PNG files are allowed (max 4 MB).'));
    return cb(null, true);
  },
});

app.get('/api/health', async (_req, res) => {
  await ensureDb();
  res.json({ ok: true, db_mode: DB_MODE, time: new Date().toISOString() });
});

// ---- AUTH ----
app.get('/api/auth/setup-status', async (_req, res) => {
  try {
    const count = await getUserCount();
    return res.json({ needsSetup: count === 0, db_mode: DB_MODE });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/setup', async (req, res) => {
  try {
    const count = await getUserCount();
    if (count > 0) {
      return res.status(403).json({ error: 'Setup is already completed. Please log in.' });
    }
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || String(password).length < 8) {
      return res.status(400).json({ error: 'Name, email, and password (min 8 characters) are required.' });
    }
    const user = await createUser({
      name: String(name).trim(),
      short_name: String(name).trim().split(/\s+/)[0],
      email: String(email).trim().toLowerCase(),
      password: String(password),
      role: 'admin',
      actorName: 'First-Run Setup',
    });
    return res.status(201).json({ ok: true, user });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Current password and new password (min 8 characters) are required.' });
    }
    const rawUser = await getRawUserById(req.user.id);
    if (!rawUser || !verifyPassword(String(currentPassword), rawUser.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    await changeUserPassword(req.user.id, String(newPassword), req.user.name);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureDb();
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
    const userRow = await getUserByEmail(String(email).trim().toLowerCase());
    if (!userRow || !userRow.active) {
      return res.status(401).json({ error: 'Invalid email or inactive account.' });
    }
    if (!verifyPassword(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }
    const payload = {
      id: Number(userRow.id),
      name: userRow.name,
      short_name: userRow.short_name,
      email: userRow.email,
      role: userRow.role,
    };
    const token = signToken(payload);
    setAuthCookie(res, token);
    return res.json({ user: payload, token, db_mode: DB_MODE });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const fresh = await getUserById(req.user.id);
  if (!fresh || !fresh.active) return res.status(401).json({ error: 'Account unavailable.' });
  const settings = await getAllSettingsMap();
  return res.json({
    user: fresh,
    db_mode: DB_MODE,
    theme: settings.theme || 'light',
  });
});

// ---- SCAN & RECEIPTS ----
app.post('/api/scan', requireAuth, upload.array('files', 100), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'Please upload at least one PDF or image.' });

    const activeBatch = await getActiveBatch();
    const results = [];

    for (const file of files) {
      const hash = sha256Buffer(file.buffer);
      const savedFile = await saveReceiptFile({
        originalFilename: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        sha256Hash: hash,
        dataBase64: file.buffer.toString('base64'),
        uploadedBy: req.user.name,
      });

      const scan = await scanReceiptBuffer({
        buffer: file.buffer,
        mimeType: file.mimetype,
        filename: file.originalname,
        currentUser: req.user,
      });

      const dup = await checkDuplicateExpense({
        batchId: activeBatch.id,
        sha256Hash: hash,
        referenceNo: scan.parsed.reference_no,
        expenseDate: scan.parsed.expense_date,
        amount: scan.parsed.amount,
        vendor: scan.parsed.vendor,
      });

      results.push({
        receipt_file_id: savedFile.id,
        original_filename: savedFile.original_filename,
        mime_type: savedFile.mime_type,
        file_size: savedFile.file_size,
        source: scan.source,
        ai_notice: scan.aiNotice,
        duplicate: dup,
        preview: scan.parsed,
      });
    }

    return res.json({ batch: activeBatch, items: results });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// View / download original receipt PDF or JPEG directly from Postgres/SQLite
app.get('/api/receipts/:id', requireAuth, async (req, res) => {
  const row = await getReceiptFileById(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Receipt file not found.' });
  const buf = Buffer.from(row.data_base64, 'base64');
  const isDownload = req.query.download === '1';
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${String(row.original_filename).replace(/"/g, '')}"`
  );
  res.setHeader('Content-Length', String(buf.length));
  return res.send(buf);
});

// ---- EXPENSES & CALCULATIONS ----
app.get('/api/expenses', requireAuth, async (req, res) => {
  try {
    const users = await listUsers();
    const { batch, expenses } = await listExpenses({
      batchId: req.query.batchId ? Number(req.query.batchId) : null,
      filters: {
        employee: req.query.employee,
        category: req.query.category,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
        search: req.query.search,
      },
    });
    const summary = summarizeExpenses(expenses, users);
    return res.json({ batch, expenses, summary, users });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/expenses', requireAuth, async (req, res) => {
  try {
    const { employee_name, expense_date, description, amount } = req.body || {};
    if (!employee_name || !expense_date || !description || amount === undefined || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Employee, Date, Description, and positive Amount are required.' });
    }
    const created = await createExpense(req.body, req.user);
    return res.status(201).json(created);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.put('/api/expenses/:id', requireAuth, async (req, res) => {
  try {
    const updated = await updateExpense(Number(req.params.id), req.body || {}, req.user);
    if (!updated) return res.status(404).json({ error: 'Expense not found.' });
    return res.json(updated);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/expenses/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await softDeleteExpense(Number(req.params.id), req.user);
    if (!deleted) return res.status(404).json({ error: 'Expense not found.' });
    return res.json({ ok: true, deleted });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/expenses/:id/restore', requireAuth, requireAdmin, async (req, res) => {
  try {
    const restored = await restoreExpense(Number(req.params.id), req.user);
    if (!restored) return res.status(404).json({ error: 'Expense not found.' });
    return res.json({ ok: true, expense: restored });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// ---- EXPORTS & WHATSAPP GENERATOR ----
app.get('/api/exports/whatsapp', requireAuth, async (req, res) => {
  try {
    const users = await listUsers();
    const { batch, expenses } = await listExpenses({
      batchId: req.query.batchId ? Number(req.query.batchId) : null,
      filters: {
        employee: req.query.employee,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
      },
    });
    const mode = req.query.mode === 'summary' ? 'summary' : 'detailed';
    const settings = await getAllSettingsMap();
    const text = generateWhatsAppMessage({
      expenses,
      users,
      mode,
      senderName: req.query.sender || settings.sender_name || req.user.short_name || req.user.name,
      batchLabel: batch.label,
    });
    return res.json({ text, count: expenses.length, batch });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/exports/excel', requireAuth, async (req, res) => {
  try {
    const users = await listUsers();
    const { batch, expenses } = await listExpenses({
      batchId: req.query.batchId ? Number(req.query.batchId) : null,
    });
    const buf = await generateSingleSheetExcel({
      expenses,
      users,
      batchLabel: batch.label || 'Team Expenses',
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Team_Expenses_Day_Wise.xlsx"');
    return res.send(Buffer.from(buf));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/exports/pdf', requireAuth, async (req, res) => {
  try {
    const users = await listUsers();
    const { batch, expenses } = await listExpenses({
      batchId: req.query.batchId ? Number(req.query.batchId) : null,
    });
    const buf = await generatePdfReport({
      expenses,
      users,
      batchLabel: batch.label || 'Team Expenses',
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="Team_Expenses_Day_Wise.pdf"');
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ---- SETTINGS, SOFT RESET, HISTORY & MEMBERS ----
app.get('/api/settings', requireAuth, async (req, res) => {
  const settings = await getAllSettingsMap();
  const isAdmin = req.user.role === 'admin';
  const apiKey = await getGeminiApiKey();
  return res.json({
    db_mode: DB_MODE,
    theme: settings.theme || 'light',
    ai_mode: settings.ai_mode || 'auto',
    sender_name: settings.sender_name || 'Jayesh',
    report_title: settings.report_title || 'Team Expense Summary',
    gemini_key_configured: Boolean(apiKey),
    gemini_key_source: settings.gemini_api_key ? 'database' : process.env.GEMINI_API_KEY ? 'env' : 'none',
    gemini_key_masked: isAdmin ? maskSecret(apiKey) : '',
  });
});

app.put('/api/settings', requireAuth, async (req, res) => {
  try {
    const { theme, ai_mode, gemini_api_key, sender_name, report_title } = req.body || {};
    if (theme === 'light' || theme === 'dark') {
      await setSetting('theme', theme, req.user.name);
    }
    if (req.user.role === 'admin') {
      if (ai_mode === 'auto' || ai_mode === 'direct_only') {
        await setSetting('ai_mode', ai_mode, req.user.name);
      }
      if (typeof gemini_api_key === 'string' && gemini_api_key.trim() !== '') {
        await setSetting('gemini_api_key', gemini_api_key.trim(), req.user.name);
        await addAuditLog({
          action: 'SETTINGS_UPDATED',
          actorName: req.user.name,
          summary: 'Updated Gemini API key securely in database settings.',
        });
      }
      if (gemini_api_key === '__CLEAR__') {
        await setSetting('gemini_api_key', '', req.user.name);
      }
      if (sender_name) await setSetting('sender_name', String(sender_name).trim(), req.user.name);
      if (report_title) await setSetting('report_title', String(report_title).trim(), req.user.name);
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.get('/api/history', requireAuth, requireAdmin, async (_req, res) => {
  const [batches, deletedExpenses, logs] = await Promise.all([
    listBatches(),
    listDeletedExpenses(),
    listAuditLogs(150),
  ]);
  return res.json({ batches, deletedExpenses, logs });
});

app.post('/api/batches/reset', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { archive_label, new_label } = req.body || {};
    const result = await softResetActiveBatch({
      archiveLabel: archive_label,
      newLabel: new_label,
      actorName: req.user.name,
    });
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/batches/:id/restore', requireAuth, requireAdmin, async (req, res) => {
  try {
    const restored = await restoreBatch(Number(req.params.id), req.user.name);
    if (!restored) return res.status(404).json({ error: 'Batch not found.' });
    return res.json({ ok: true, batch: restored });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.get('/api/users', requireAuth, async (_req, res) => {
  const users = await listUsers();
  return res.json(users);
});

app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, short_name, email, password, role } = req.body || {};
    if (!name || !email || !password || String(password).length < 4) {
      return res.status(400).json({ error: 'Name, email, and password (min 4 chars) are required.' });
    }
    const user = await createUser({ name, short_name, email, password, role, actorName: req.user.name });
    return res.status(201).json(user);
  } catch (err) {
    return res.status(400).json({ error: err.message.includes('UNIQUE') || err.message.includes('duplicate') ? 'Email already exists.' : err.message });
  }
});

app.put('/api/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const updated = await updateUser(Number(req.params.id), req.body || {}, req.user.name);
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    return res.json(updated);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/users/sync-names', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await syncAllMemberNamesToExpenses(req.user.name);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File too large. Maximum allowed size is 4 MB per file.' });
  }
  if (err?.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Too many files in one batch (max 100) or invalid file field.' });
  }
  res.status(400).json({ error: err.message || 'Server error.' });
});
