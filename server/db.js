import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import { hashPassword } from './auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const APP_ROOT = path.resolve(__dirname, '..');
export const PARENT_RECEIPTS_DIR = path.resolve(APP_ROOT, '..');

// Determine mode: Neon Postgres if DATABASE_URL is configured, else local SQLite dev DB
const DATABASE_URL = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';
export const DB_MODE = DATABASE_URL ? 'neon' : 'sqlite';

let sqlClient = null;
let sqliteDb = null;
let initPromise = null;

function roundMoney(v) {
  const n = Number(v || 0);
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeDate(val) {
  if (!val) return '';
  if (val instanceof Date) {
    // Use LOCAL calendar getters — NEVER .toISOString() which shifts IST midnight back 1 day to UTC!
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : s;
}

function normalizeBool(val) {
  return val === true || val === 1 || val === '1' || val === 'true';
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    short_name: row.short_name,
    email: row.email,
    role: row.role,
    active: normalizeBool(row.active),
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapExpense(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    batch_id: Number(row.batch_id),
    user_id: row.user_id != null ? Number(row.user_id) : null,
    employee_name: row.employee_name,
    expense_date: normalizeDate(row.expense_date),
    expense_time: row.expense_time || '',
    description: row.description,
    category: row.category || 'Travel',
    vendor: row.vendor || '',
    reference_no: row.reference_no || '',
    route_or_details: row.route_or_details || '',
    amount: roundMoney(row.amount),
    payment_mode: row.payment_mode || 'Cash',
    receipt_file_id: row.receipt_file_id != null ? Number(row.receipt_file_id) : null,
    receipt_filename: row.receipt_filename || null,
    receipt_mime_type: row.receipt_mime_type || null,
    receipt_file_size: row.receipt_file_size != null ? Number(row.receipt_file_size) : null,
    source: row.source || 'pdf_parser',
    is_deleted: normalizeBool(row.is_deleted),
    deleted_by: row.deleted_by || null,
    deleted_at: row.deleted_at ? (row.deleted_at instanceof Date ? row.deleted_at.toISOString() : String(row.deleted_at)) : null,
    created_by: row.created_by || '',
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

// Unified query helper: converts `$1, $2` to `?` for SQLite automatically
async function query(pgSql, params = []) {
  if (DB_MODE === 'neon') {
    return sqlClient(pgSql, params);
  }
  const sqliteSql = pgSql.replace(/\$(\d+)/g, '?');
  const trimmed = sqliteSql.trim().toUpperCase();
  const stmt = sqliteDb.prepare(sqliteSql);
  if (trimmed.startsWith('SELECT') || trimmed.includes('RETURNING ')) {
    return stmt.all(...params);
  }
  stmt.run(...params);
  return [];
}

async function initDbInternal() {
  if (DB_MODE === 'neon') {
    sqlClient = neon(DATABASE_URL);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS batches (
        id SERIAL PRIMARY KEY,
        label TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_by TEXT NOT NULL DEFAULT 'System',
        archived_by TEXT,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS receipt_files (
        id SERIAL PRIMARY KEY,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        extracted_text TEXT NOT NULL DEFAULT '',
        uploaded_by TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS expenses (
        id SERIAL PRIMARY KEY,
        batch_id INTEGER NOT NULL REFERENCES batches(id),
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        employee_name TEXT NOT NULL,
        expense_date DATE NOT NULL,
        expense_time TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Travel',
        vendor TEXT NOT NULL DEFAULT '',
        reference_no TEXT NOT NULL DEFAULT '',
        route_or_details TEXT NOT NULL DEFAULT '',
        amount NUMERIC(10, 2) NOT NULL,
        payment_mode TEXT NOT NULL DEFAULT 'Cash',
        receipt_file_id INTEGER REFERENCES receipt_files(id) ON DELETE SET NULL,
        source TEXT NOT NULL DEFAULT 'pdf_parser',
        is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
        deleted_by TEXT,
        deleted_at TIMESTAMPTZ,
        created_by TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
        expense_id INTEGER REFERENCES expenses(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        summary TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await sqlClient(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by TEXT NOT NULL DEFAULT 'System',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const dataDir = path.join(APP_ROOT, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    sqliteDb = new DatabaseSync(path.join(dataDir, 'spendcalculater.db'));
    sqliteDb.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE IF NOT EXISTS batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by TEXT NOT NULL DEFAULT 'System',
        archived_by TEXT,
        archived_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE IF NOT EXISTS receipt_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        extracted_text TEXT NOT NULL DEFAULT '',
        uploaded_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL REFERENCES batches(id),
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        employee_name TEXT NOT NULL,
        expense_date TEXT NOT NULL,
        expense_time TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Travel',
        vendor TEXT NOT NULL DEFAULT '',
        reference_no TEXT NOT NULL DEFAULT '',
        route_or_details TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL,
        payment_mode TEXT NOT NULL DEFAULT 'Cash',
        receipt_file_id INTEGER REFERENCES receipt_files(id) ON DELETE SET NULL,
        source TEXT NOT NULL DEFAULT 'pdf_parser',
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_by TEXT,
        deleted_at TEXT,
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
        expense_id INTEGER REFERENCES expenses(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        summary TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by TEXT NOT NULL DEFAULT 'System',
        updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
    `);
  }

  await ensureSeedData();
}

export async function ensureDb() {
  if (!initPromise) {
    initPromise = initDbInternal();
  }
  return initPromise;
}

const INITIAL_24_EXPENSES = [
  ['2026-12-17', '08:37 AM', 'Jayesh Pingale', 'Morning Cab (Uber)', 'Travel', 'Uber Go AC', 'MH04LE3216', 'Kamothe Panvel -> Kalher Bhiwandi (40.90 km)', 799.95, 'Cash', 'Receipt_17Dec2026_045836.pdf'],
  ['2026-12-17', '09:02 AM', 'Sahil Sunil', 'Morning Cab (Rapido)', 'Travel', 'Rapido Car', 'RD17974779731566071', 'Kasheli Kalher -> Shahad Ulhasnagar', 443.00, 'Cash', 'DOC-20261217-WA0053.pdf'],
  ['2026-12-17', '10:21 PM', 'Jayesh Pingale', 'Night Cab (Uber)', 'Travel', 'Uber Go AC', 'MH46DL4668', 'Narpoli Bhiwandi -> Kamothe Panvel (51.68 km)', 699.96, 'Cash', 'Receipt_17Dec2026_183016.pdf'],
  ['2026-12-17', '10:22 PM', 'Akshay Ghule', 'Night Rickshaw (Uber Auto)', 'Travel', 'Uber Auto', 'MH02EW2228', 'Kamatghar -> Thane West (15.27 km)', 258.18, 'Cash', 'receipt_633d5466-3376-4a90-8484-5e726f4ed946.pdf'],
  ['2026-12-17', '10:26 PM', 'Sahil Sunil', 'Night Cab (Rapido)', 'Travel', 'Rapido Car', 'RD17975262651920858', 'Shahad Ulhasnagar -> Narpoli Bhiwandi', 305.00, 'Cash', 'DOC-20261217-WA0054.pdf'],
  ['2026-12-18', '08:55 AM', 'Sahil Sunil', 'Morning Cab (Uber Auto)', 'Travel', 'Uber Auto', 'MH03CN7285', 'Shahad -> Kalher Bhiwandi (22.45 km)', 348.42, 'Cash', 'Receipt_18Dec2026_103600.pdf'],
  ['2026-12-18', '10:26 AM', 'Om Rathod', 'Morning Rickshaw (Uber Auto)', 'Travel', 'Uber Auto', 'MH03DC8092', 'Paradise Tower Naupada -> Kalher (8.20 km)', 173.38, 'Cash', 'Receipt_18Dec2026_052737.pdf'],
  ['2026-12-18', '12:24 PM', 'Sahil Sunil', 'Kasheli to Balkum (Rapido)', 'Travel', 'Rapido Car', 'RD17975767347418644', 'Balkum Naka <-> Kalher/Kasheli', 106.00, 'Cash', 'CAB_RECEIPT_RD17975767347418644.pdf'],
  ['2026-12-18', '04:01 PM', 'Sahil Sunil', 'Lunch (Chinese Bite & Tandoor)', 'Food', 'Chinese Bite & Tandoor', 'Bill #58311', 'Table 11 | 5 items, Qty 7 | PAID', 1010.00, 'Cash', 'WhatsApp Image 2026-12-22 at 10.07.55 PM.jpeg'],
  ['2026-12-18', '04:39 PM', 'Sahil Sunil', 'Balkum to Dhamankar Naka (Uber)', 'Travel', 'Uber Go AC', 'MH01EW9654', 'Balkum Naka -> Kamatghar Bhiwandi (10.23 km)', 349.95, 'Cash', 'Receipt_18Dec2026_172703.pdf'],
  ['2026-12-18', '07:47 PM', 'Sahil Sunil', 'Night Cab (Uber)', 'Travel', 'Uber Go AC', 'MH05GA9614', 'Kamatghar -> Kalyan East (16.95 km)', 429.94, 'Cash', 'Receipt_18Dec2026_212103 (1).pdf'],
  ['2026-12-18', '08:11 PM', 'Om Rathod', 'Night Cab (Uber)', 'Travel', 'Uber Go AC', 'MH01EE8102', 'Anjurphata -> Kamothe Panvel (48.81 km)', 699.94, 'Cash', 'Receipt_18Dec2026_170109.pdf'],
  ['2026-12-19', '09:34 AM', 'Sahil Sunil', 'Morning Ride (Rapido Auto)', 'Travel', 'Rapido Auto', 'RD17976527948428429', 'Owale Thane West -> Thane Railway Station', 193.00, 'Cash', 'DOC-20261220-WA0004.pdf'],
  ['2026-12-19', '10:20 AM', 'Om Rathod', 'Morning Auto (Rapido)', 'Travel', 'Rapido Auto', 'RD17976555378055121', 'Owale -> Paradise Tower Naupada', 204.00, 'Cash', 'AUTO_RECEIPT_RD17976555378055121.pdf'],
  ['2026-12-19', '11:52 AM', 'Sahil Sunil', 'Traveling between stations (Rapido)', 'Travel', 'Rapido Car', 'RD17976606517752265', 'Gaimukh Gaon -> Owale Thane West', 135.00, 'Cash', 'CAB_RECEIPT_RD17976606517752265.pdf'],
  ['2026-12-19', '06:18 PM', 'Sahil Sunil', 'Traveling between stations (Uber)', 'Travel', 'Uber Go AC', 'MH47BL2442', 'Bhayandarpada -> Owale Thane West (1.40 km)', 169.94, 'Cash', 'Receipt_19Dec2026_182930.pdf'],
  ['2026-12-19', '11:09 PM', 'Sahil Sunil', 'Traveling between stations (Rapido)', 'Travel', 'Rapido Car', 'RD17977017516594280', 'Laxmi Nagar -> Gokul Nagar Thane', 226.00, 'Cash', 'CAB_RECEIPT_RD17977017516594280.pdf'],
  ['2026-12-20', '02:31 AM', 'Sahil Sunil', 'Night Ride (Uber)', 'Travel', 'Uber Go AC', 'MH01EW1284', 'Laxmi Nagar -> Shahad Ulhasnagar (25.51 km)', 439.93, 'Cash', 'Receipt_20Dec2026_032548.pdf'],
  ['2026-12-20', '02:32 AM', 'Om Rathod', 'Night Cab (Uber)', 'Travel', 'Uber Go AC', 'MH01EW9064', 'J K Gram Thane -> Kamothe Panvel (38.02 km)', 629.94, 'Cash', 'Receipt_19Dec2026_220052.pdf'],
  ['2026-12-21', '11:21 AM', 'Jayesh Pingale', 'Morning Cab (Rapido - Thane to Rabale)', 'Travel', 'Rapido Car', 'RD17978320313135881', 'Sheth Zuri Thane West -> MIDC Rabale Navi Mumbai', 235.00, 'Cash', 'CAB_RECEIPT_RD17978320313135881.pdf'],
  ['2026-12-21', '07:54 PM', 'Sahil Sunil', 'Evening Auto (Rapido)', 'Travel', 'Rapido Auto', 'RD17978628048371012', 'Jambli Naka -> Bhayandarpada Thane', 253.00, 'Cash', 'AUTO_RECEIPT_RD17978628048371012.pdf'],
  ['2026-12-22', '10:30 AM', 'Aditya Ellhe', 'Morning Cab (Rapido)', 'Travel', 'Rapido Car', 'RD17979150111374074', 'Cosmos Jewels Ghodbunder -> Naupada Thane', 187.00, 'Cash', 'CAB_RECEIPT_RD17979150111374074.pdf'],
  ['2026-12-22', '03:38 PM', 'Jayesh Pingale', 'Team Lunch (Aagri Tadka)', 'Food', 'Aagri Tadka', 'Bill #885', 'Paneer Tikka, Veg Kolhapuri, 12 Chapati, Fried Rice, Water', 980.00, 'UPI', 'WhatsApp Image 2026-12-22 at 10.09.04 PM.jpeg'],
  ['2026-12-22', '04:38 PM', 'Sahil Sunil', 'Afternoon Cab (Uber)', 'Travel', 'Uber Go AC', 'MH04NB8933', 'Kavesar Ghodbunder -> Jambli Naka Thane (8.37 km)', 229.94, 'Cash', 'Receipt_22Dec2026_170645.pdf'],
];

function guessMime(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

async function ensureSeedData() {
  // Always ensure default app settings & at least one active batch exist.
  // NO hardcoded demo passwords! On a fresh DB (e.g., Neon Postgres on Vercel),
  // if ADMIN_EMAIL + ADMIN_PASSWORD env vars are provided, create the admin account;
  // otherwise the app shows the one-time First-Run Admin Setup screen at /login.
  const userRows = await query('SELECT COUNT(*) AS cnt FROM users');
  const count = Number(userRows[0]?.cnt || 0);
  if (count > 0) return;

  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envPass = (process.env.ADMIN_PASSWORD || '').trim();
  const envName = (process.env.ADMIN_NAME || 'Admin').trim();

  if (envEmail && envPass.length >= 8) {
    const hash = hashPassword(envPass);
    await query(
      `INSERT INTO users (name, short_name, email, password_hash, role, active)
       VALUES ($1, $2, $3, $4, 'admin', $5)`,
      [envName, envName.split(/\s+/)[0], envEmail, hash, DB_MODE === 'neon' ? true : 1]
    );
  }

  const batchRows = await query('SELECT COUNT(*) AS cnt FROM batches');
  if (Number(batchRows[0]?.cnt || 0) === 0) {
    const createdBatch = await query(
      `INSERT INTO batches (label, is_active, created_by) VALUES ($1, $2, $3) RETURNING id`,
      ['Expense Cycle', DB_MODE === 'neon' ? true : 1, 'System']
    );
    await addAuditLog({
      batchId: Number(createdBatch[0].id),
      action: 'BATCH_CREATED',
      actorName: 'System',
      summary: 'Created initial active expense cycle.',
    });
  }

  const defaults = [
    ['theme', 'light'],
    ['ai_mode', 'auto'],
    ['sender_name', envName.split(/\s+/)[0] || 'Admin'],
    ['report_title', 'Team Expense Summary'],
  ];
  for (const [k, v] of defaults) {
    const exists = await query('SELECT key FROM app_settings WHERE key = $1 LIMIT 1', [k]);
    if (!exists[0]) {
      await query(
        `INSERT INTO app_settings (key, value, updated_by) VALUES ($1, $2, $3)`,
        [k, v, 'System']
      );
    }
  }
}

export async function getUserCount() {
  await ensureDb();
  const rows = await query('SELECT COUNT(*) AS cnt FROM users');
  return Number(rows[0]?.cnt || 0);
}

export async function getRawUserById(id) {
  await ensureDb();
  const rows = await query('SELECT * FROM users WHERE id = $1 LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

export async function changeUserPassword(id, newPassword, actorName) {
  await ensureDb();
  const hash = hashPassword(newPassword);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, Number(id)]);
  await addAuditLog({
    action: 'PASSWORD_CHANGED',
    actorName,
    summary: `Password changed for user #${id}.`,
  });
}

// ---------- USERS ----------
export async function getUserByEmail(email) {
  await ensureDb();
  const rows = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [email]);
  return rows[0] || null;
}

export async function getUserById(id) {
  await ensureDb();
  const rows = await query('SELECT * FROM users WHERE id = $1 LIMIT 1', [Number(id)]);
  return mapUser(rows[0]);
}

export async function listUsers() {
  await ensureDb();
  const rows = await query('SELECT * FROM users ORDER BY id ASC');
  return rows.map(mapUser);
}

export async function createUser({ name, short_name, email, password, role = 'member', actorName = 'Admin' }) {
  await ensureDb();
  const cleanName = String(name).trim();
  const cleanShort = String(short_name || cleanName.split(/\s+/)[0]).trim();
  const cleanEmail = String(email).trim().toLowerCase();
  const hash = hashPassword(password);
  const rows = await query(
    `INSERT INTO users (name, short_name, email, password_hash, role, active)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [cleanName, cleanShort, cleanEmail, hash, role === 'admin' ? 'admin' : 'member', DB_MODE === 'neon' ? true : 1]
  );
  const user = mapUser(rows[0]);
  await addAuditLog({
    action: 'USER_CREATED',
    actorName,
    summary: `Added team member ${user.name} (${user.email}, ${user.role}).`,
    afterJson: JSON.stringify(user),
  });
  return user;
}

export async function updateUser(id, { name, short_name, email, role, active, password, sync_expenses = true }, actorName = 'Admin') {
  await ensureDb();
  const existingRows = await query('SELECT * FROM users WHERE id = $1 LIMIT 1', [Number(id)]);
  const ex = existingRows[0];
  if (!ex) return null;
  const nextName = name !== undefined && String(name).trim() ? String(name).trim() : ex.name;
  const nextShort =
    short_name !== undefined && String(short_name).trim()
      ? String(short_name).trim()
      : nextName !== ex.name
      ? nextName.split(/\s+/)[0]
      : ex.short_name;
  const nextEmail = email !== undefined && String(email).trim() ? String(email).trim().toLowerCase() : ex.email;
  const nextRole = role === 'admin' || role === 'member' ? role : ex.role;
  const nextHash = password && String(password).length >= 4 ? hashPassword(password) : ex.password_hash;
  const nextActive = active !== undefined ? (DB_MODE === 'neon' ? Boolean(active) : active ? 1 : 0) : ex.active;
  const rows = await query(
    `UPDATE users SET name = $1, short_name = $2, email = $3, role = $4, active = $5, password_hash = $6
     WHERE id = $7 RETURNING *`,
    [nextName, nextShort, nextEmail, nextRole, nextActive, nextHash, Number(id)]
  );
  const updated = mapUser(rows[0]);
  if (sync_expenses) {
    const oldFirst = ex.name.split(/\s+/)[0];
    const newFirst = nextName.split(/\s+/)[0];
    // Match ONLY by employee_name — NEVER blindly by user_id which may belong to the uploader!
    await query(
      `UPDATE expenses SET employee_name = $1, user_id = $2
       WHERE LOWER(employee_name) = LOWER($3)
          OR LOWER(employee_name) = LOWER($4)
          OR LOWER(employee_name) = LOWER($5)
          OR LOWER(employee_name) = LOWER($6)`,
      [nextName, Number(id), ex.name, ex.short_name || ex.name, oldFirst, newFirst]
    );
  }
  await addAuditLog({
    action: 'USER_UPDATED',
    actorName,
    summary: `Updated member ${ex.name} → ${updated.name} (${updated.email}, ${updated.role}, active: ${updated.active}).`,
  });
  return updated;
}

export async function syncAllMemberNamesToExpenses(actorName = 'Admin') {
  await ensureDb();
  const users = await listUsers();
  let matchedRules = 0;
  for (const u of users) {
    const first = u.name.split(/\s+/)[0];
    await query(
      `UPDATE expenses SET employee_name = $1, user_id = $2
       WHERE LOWER(employee_name) = LOWER($1)
          OR LOWER(employee_name) = LOWER($3)
          OR LOWER(employee_name) = LOWER($4)`,
      [u.name, Number(u.id), u.short_name || u.name, first]
    );
    matchedRules += 1;
  }
  await addAuditLog({
    action: 'NAMES_SYNCED',
    actorName,
    summary: `Synced full names for ${matchedRules} team member(s) across all saved expenses.`,
  });
  return { synced_members: matchedRules };
}

export async function resolveUserIdByName(employeeName) {
  if (!employeeName) return null;
  const users = await listUsers();
  const target = String(employeeName).trim().toLowerCase();
  const targetFirst = target.split(/\s+/)[0];
  const matched = users.find((u) => {
    const uName = u.name.toLowerCase();
    const uShort = (u.short_name || '').toLowerCase();
    const uFirst = uName.split(/\s+/)[0];
    return uName === target || uShort === target || uFirst === targetFirst;
  });
  return matched ? matched.id : null;
}

// ---------- BATCHES ----------
export async function getActiveBatch() {
  await ensureDb();
  const val = DB_MODE === 'neon' ? true : 1;
  const rows = await query('SELECT * FROM batches WHERE is_active = $1 ORDER BY id DESC LIMIT 1', [val]);
  if (rows[0]) {
    return {
      ...rows[0],
      id: Number(rows[0].id),
      is_active: true,
    };
  }
  const created = await query(
    `INSERT INTO batches (label, is_active, created_by) VALUES ($1, $2, $3) RETURNING *`,
    ['New Expense Cycle', val, 'System']
  );
  return { ...created[0], id: Number(created[0].id), is_active: true };
}

export async function listBatches() {
  await ensureDb();
  const rows = await query(`
    SELECT b.*,
      (SELECT COUNT(*) FROM expenses e WHERE e.batch_id = b.id AND e.is_deleted = ${DB_MODE === 'neon' ? 'FALSE' : '0'}) AS item_count,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.batch_id = b.id AND e.is_deleted = ${DB_MODE === 'neon' ? 'FALSE' : '0'}) AS total_amount
    FROM batches b
    ORDER BY b.id DESC
  `);
  return rows.map((r) => ({
    ...r,
    id: Number(r.id),
    is_active: normalizeBool(r.is_active),
    item_count: Number(r.item_count || 0),
    total_amount: roundMoney(r.total_amount || 0),
  }));
}

export async function softResetActiveBatch({ newLabel, archiveLabel, actorName }) {
  await ensureDb();
  const current = await getActiveBatch();
  const falseVal = DB_MODE === 'neon' ? false : 0;
  const trueVal = DB_MODE === 'neon' ? true : 1;
  const finalArchiveLabel = archiveLabel?.trim() || current.label;
  const nextLabel = newLabel?.trim() || `Expense Cycle ${new Date().toLocaleDateString('en-GB')}`;

  await query(
    `UPDATE batches SET label = $1, is_active = $2, archived_by = $3, archived_at = ${
      DB_MODE === 'neon' ? 'NOW()' : "datetime('now', 'localtime')"
    } WHERE id = $4`,
    [finalArchiveLabel, falseVal, actorName, current.id]
  );

  const created = await query(
    `INSERT INTO batches (label, is_active, created_by) VALUES ($1, $2, $3) RETURNING *`,
    [nextLabel, trueVal, actorName]
  );
  const newBatch = { ...created[0], id: Number(created[0].id), is_active: true };

  await addAuditLog({
    batchId: current.id,
    action: 'BATCH_RESET',
    actorName,
    summary: `Archived batch "${finalArchiveLabel}" (no data deleted) and started new cycle "${nextLabel}".`,
  });

  return { archivedBatchId: current.id, newBatch };
}

export async function restoreBatch(batchId, actorName) {
  await ensureDb();
  const targetRows = await query('SELECT * FROM batches WHERE id = $1 LIMIT 1', [Number(batchId)]);
  const target = targetRows[0];
  if (!target) return null;

  const current = await getActiveBatch();
  const falseVal = DB_MODE === 'neon' ? false : 0;
  const trueVal = DB_MODE === 'neon' ? true : 1;

  if (current.id !== Number(batchId)) {
    await query(
      `UPDATE batches SET is_active = $1, archived_by = $2, archived_at = ${
        DB_MODE === 'neon' ? 'NOW()' : "datetime('now', 'localtime')"
      } WHERE id = $3`,
      [falseVal, actorName, current.id]
    );
  }
  await query(
    `UPDATE batches SET is_active = $1, archived_by = NULL, archived_at = NULL WHERE id = $2`,
    [trueVal, Number(batchId)]
  );

  await addAuditLog({
    batchId: Number(batchId),
    action: 'BATCH_RESTORED',
    actorName,
    summary: `Restored batch "${target.label}" as the active workspace (previous active batch archived safely).`,
  });

  return { ...target, id: Number(target.id), is_active: true };
}

// ---------- RECEIPT FILES ----------
export async function saveReceiptFile({ originalFilename, mimeType, fileSize, sha256Hash, dataBase64, extractedText = '', uploadedBy = '' }) {
  await ensureDb();
  const rows = await query(
    `INSERT INTO receipt_files (original_filename, mime_type, file_size, sha256_hash, data_base64, extracted_text, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, original_filename, mime_type, file_size, sha256_hash, uploaded_by, created_at`,
    [originalFilename, mimeType, fileSize, sha256Hash, dataBase64, extractedText, uploadedBy]
  );
  return { ...rows[0], id: Number(rows[0].id) };
}

export async function getReceiptFileById(id) {
  await ensureDb();
  const rows = await query('SELECT * FROM receipt_files WHERE id = $1 LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

export async function checkDuplicateExpense({ batchId, sha256Hash, referenceNo, expenseDate, amount, vendor }) {
  await ensureDb();
  const falseVal = DB_MODE === 'neon' ? false : 0;

  if (sha256Hash) {
    const hashRows = await query(
      `SELECT e.id, e.employee_name, e.expense_date, e.amount, e.description, r.original_filename
       FROM expenses e
       JOIN receipt_files r ON r.id = e.receipt_file_id
       WHERE e.batch_id = $1 AND e.is_deleted = $2 AND r.sha256_hash = $3 LIMIT 1`,
      [Number(batchId), falseVal, sha256Hash]
    );
    if (hashRows[0]) {
      return {
        isDuplicate: true,
        reason: `Identical file already added: "${hashRows[0].original_filename}" (${hashRows[0].employee_name}, ₹${hashRows[0].amount}).`,
        existing: mapExpense(hashRows[0]),
      };
    }
  }

  if (referenceNo && String(referenceNo).length >= 5 && !/^MH\d{2}/i.test(referenceNo)) {
    const refRows = await query(
      `SELECT e.* FROM expenses e
       WHERE e.batch_id = $1 AND e.is_deleted = $2 AND LOWER(e.reference_no) = LOWER($3) LIMIT 1`,
      [Number(batchId), falseVal, String(referenceNo)]
    );
    if (refRows[0]) {
      return {
        isDuplicate: true,
        reason: `Duplicate Ride/Bill ID "${referenceNo}" already exists for ${refRows[0].employee_name} (₹${refRows[0].amount}).`,
        existing: mapExpense(refRows[0]),
      };
    }
  }

  if (expenseDate && amount > 0 && vendor) {
    const fz = await query(
      `SELECT e.* FROM expenses e
       WHERE e.batch_id = $1 AND e.is_deleted = $2
         AND e.expense_date = $3 AND ABS(e.amount - $4) < 0.01 AND LOWER(e.vendor) = LOWER($5) LIMIT 1`,
      [Number(batchId), falseVal, expenseDate, Number(amount), String(vendor)]
    );
    if (fz[0]) {
      return {
        isDuplicate: true,
        reason: `Possible duplicate: same date, amount (₹${amount}) & vendor (${vendor}) already exists.`,
        existing: mapExpense(fz[0]),
      };
    }
  }

  return { isDuplicate: false, reason: '', existing: null };
}

// ---------- EXPENSES ----------
export async function listExpenses({ batchId = null, includeDeleted = false, filters = {} } = {}) {
  await ensureDb();
  const activeBatch = batchId ? { id: Number(batchId) } : await getActiveBatch();
  const clauses = ['e.batch_id = $1'];
  const params = [activeBatch.id];
  let idx = 2;

  if (!includeDeleted) {
    clauses.push(`e.is_deleted = ${DB_MODE === 'neon' ? 'FALSE' : '0'}`);
  }
  if (filters.employee && filters.employee !== 'all') {
    clauses.push(`LOWER(e.employee_name) = LOWER($${idx++})`);
    params.push(String(filters.employee));
  }
  if (filters.category && filters.category !== 'all') {
    clauses.push(`LOWER(e.category) = LOWER($${idx++})`);
    params.push(String(filters.category));
  }
  if (filters.startDate) {
    clauses.push(`e.expense_date >= $${idx++}`);
    params.push(String(filters.startDate));
  }
  if (filters.endDate) {
    clauses.push(`e.expense_date <= $${idx++}`);
    params.push(String(filters.endDate));
  }
  if (filters.search && String(filters.search).trim()) {
    const q = `%${String(filters.search).trim().toLowerCase()}%`;
    clauses.push(
      `(LOWER(e.employee_name) LIKE $${idx} OR LOWER(e.description) LIKE $${idx} OR LOWER(e.vendor) LIKE $${idx} OR LOWER(e.reference_no) LIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const dateColSql = DB_MODE === 'neon' ? 'e.expense_date::text AS expense_date' : 'e.expense_date';
  const rows = await query(
    `SELECT e.*, ${dateColSql},
      r.original_filename AS receipt_filename,
      r.mime_type AS receipt_mime_type,
      r.file_size AS receipt_file_size
     FROM expenses e
     LEFT JOIN receipt_files r ON r.id = e.receipt_file_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY e.expense_date ASC, e.expense_time ASC, e.id ASC`,
    params
  );

  return { batch: activeBatch, expenses: rows.map(mapExpense) };
}

export async function listDeletedExpenses() {
  await ensureDb();
  const trueVal = DB_MODE === 'neon' ? true : 1;
  const dateColSql = DB_MODE === 'neon' ? 'e.expense_date::text AS expense_date' : 'e.expense_date';
  const rows = await query(
    `SELECT e.*, ${dateColSql},
      r.original_filename AS receipt_filename,
      r.mime_type AS receipt_mime_type,
      r.file_size AS receipt_file_size
     FROM expenses e
     LEFT JOIN receipt_files r ON r.id = e.receipt_file_id
     WHERE e.is_deleted = $1
     ORDER BY e.deleted_at DESC, e.id DESC`,
    [trueVal]
  );
  return rows.map(mapExpense);
}

export async function createExpense(data, actor) {
  await ensureDb();
  const batch = data.batch_id ? { id: Number(data.batch_id) } : await getActiveBatch();
  const falseVal = DB_MODE === 'neon' ? false : 0;
  // Resolve user_id strictly from employee_name — NOT from actor.id (the uploader!)
  const resolvedUserId =
    data.user_id !== undefined && data.user_id !== null
      ? Number(data.user_id)
      : await resolveUserIdByName(data.employee_name);

  const rows = await query(
    `INSERT INTO expenses (
      batch_id, user_id, employee_name, expense_date, expense_time, description,
      category, vendor, reference_no, route_or_details, amount, payment_mode,
      receipt_file_id, source, is_deleted, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    RETURNING *`,
    [
      batch.id,
      resolvedUserId,
      String(data.employee_name).trim(),
      String(data.expense_date),
      String(data.expense_time || ''),
      String(data.description).trim(),
      String(data.category || 'Travel'),
      String(data.vendor || ''),
      String(data.reference_no || ''),
      String(data.route_or_details || ''),
      roundMoney(data.amount),
      String(data.payment_mode || 'Cash'),
      data.receipt_file_id ? Number(data.receipt_file_id) : null,
      String(data.source || 'pdf_parser'),
      falseVal,
      actor?.name || 'User',
    ]
  );
  const created = mapExpense(rows[0]);
  await addAuditLog({
    batchId: batch.id,
    expenseId: created.id,
    action: 'ADDED',
    actorName: actor?.name || 'User',
    summary: `Added ₹${created.amount.toFixed(2)} — ${created.employee_name}: ${created.description} (${created.expense_date}).`,
    afterJson: JSON.stringify(created),
  });
  return created;
}

export async function updateExpense(id, patch, actor) {
  await ensureDb();
  const existingRows = await query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [Number(id)]);
  if (!existingRows[0]) return null;
  const before = mapExpense(existingRows[0]);

  const nextEmpName = patch.employee_name ?? before.employee_name;
  const resolvedUserId =
    patch.user_id !== undefined
      ? patch.user_id
      : await resolveUserIdByName(nextEmpName);

  const rows = await query(
    `UPDATE expenses SET
      user_id = $1,
      employee_name = $2,
      expense_date = $3,
      expense_time = $4,
      description = $5,
      category = $6,
      vendor = $7,
      reference_no = $8,
      route_or_details = $9,
      amount = $10,
      payment_mode = $11,
      updated_at = ${DB_MODE === 'neon' ? 'NOW()' : "datetime('now', 'localtime')"}
     WHERE id = $12
     RETURNING *`,
    [
      resolvedUserId,
      nextEmpName,
      patch.expense_date ?? before.expense_date,
      patch.expense_time ?? before.expense_time,
      patch.description ?? before.description,
      patch.category ?? before.category,
      patch.vendor ?? before.vendor,
      patch.reference_no ?? before.reference_no,
      patch.route_or_details ?? before.route_or_details,
      patch.amount !== undefined ? roundMoney(patch.amount) : before.amount,
      patch.payment_mode ?? before.payment_mode,
      Number(id),
    ]
  );
  const after = mapExpense(rows[0]);
  await addAuditLog({
    batchId: after.batch_id,
    expenseId: after.id,
    action: 'EDITED',
    actorName: actor?.name || 'User',
    summary: `Edited #${after.id} (${after.employee_name}): ₹${before.amount.toFixed(2)} → ₹${after.amount.toFixed(2)}, "${after.description}".`,
    beforeJson: JSON.stringify(before),
    afterJson: JSON.stringify(after),
  });
  return after;
}

export async function softDeleteExpense(id, actor) {
  await ensureDb();
  const existingRows = await query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [Number(id)]);
  if (!existingRows[0]) return null;
  const before = mapExpense(existingRows[0]);
  const trueVal = DB_MODE === 'neon' ? true : 1;

  await query(
    `UPDATE expenses SET is_deleted = $1, deleted_by = $2, deleted_at = ${
      DB_MODE === 'neon' ? 'NOW()' : "datetime('now', 'localtime')"
    } WHERE id = $3`,
    [trueVal, actor?.name || 'User', Number(id)]
  );
  await addAuditLog({
    batchId: before.batch_id,
    expenseId: before.id,
    action: 'DELETED',
    actorName: actor?.name || 'User',
    summary: `Moved #${before.id} to History (soft-delete): ${before.employee_name} — ${before.description} (₹${before.amount.toFixed(2)}).`,
    beforeJson: JSON.stringify(before),
  });
  return before;
}

export async function restoreExpense(id, actor) {
  await ensureDb();
  const existingRows = await query('SELECT * FROM expenses WHERE id = $1 LIMIT 1', [Number(id)]);
  if (!existingRows[0]) return null;
  const before = mapExpense(existingRows[0]);
  const falseVal = DB_MODE === 'neon' ? false : 0;

  const rows = await query(
    `UPDATE expenses SET is_deleted = $1, deleted_by = NULL, deleted_at = NULL WHERE id = $2 RETURNING *`,
    [falseVal, Number(id)]
  );
  const after = mapExpense(rows[0]);
  await addAuditLog({
    batchId: after.batch_id,
    expenseId: after.id,
    action: 'RESTORED',
    actorName: actor?.name || 'User',
    summary: `Restored #${after.id}: ${after.employee_name} — ${after.description} (₹${after.amount.toFixed(2)}).`,
  });
  return after;
}

// ---------- AUDIT LOGS & SETTINGS ----------
export async function addAuditLog({ batchId = null, expenseId = null, action, actorName, summary, beforeJson = null, afterJson = null }) {
  await query(
    `INSERT INTO audit_logs (batch_id, expense_id, action, actor_name, summary, before_json, after_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [batchId, expenseId, action, actorName, summary, beforeJson, afterJson]
  );
}

export async function listAuditLogs(limit = 100) {
  await ensureDb();
  const rows = await query(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1`, [Number(limit)]);
  return rows.map((r) => ({
    ...r,
    id: Number(r.id),
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }));
}

export async function getSetting(key, fallback = '') {
  await ensureDb();
  const rows = await query('SELECT value FROM app_settings WHERE key = $1 LIMIT 1', [key]);
  return rows[0]?.value ?? fallback;
}

export async function setSetting(key, value, actorName = 'Admin') {
  await ensureDb();
  const existing = await query('SELECT key FROM app_settings WHERE key = $1 LIMIT 1', [key]);
  if (existing[0]) {
    await query(
      `UPDATE app_settings SET value = $1, updated_by = $2, updated_at = ${
        DB_MODE === 'neon' ? 'NOW()' : "datetime('now', 'localtime')"
      } WHERE key = $3`,
      [String(value), actorName, key]
    );
  } else {
    await query(
      `INSERT INTO app_settings (key, value, updated_by) VALUES ($1, $2, $3)`,
      [key, String(value), actorName]
    );
  }
}

export async function getAllSettingsMap() {
  await ensureDb();
  const rows = await query('SELECT key, value FROM app_settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function getGeminiApiKey() {
  const fromDb = await getSetting('gemini_api_key', '');
  if (fromDb && fromDb.trim()) return fromDb.trim();
  return (process.env.GEMINI_API_KEY || '').trim();
}

// Compute member totals + day-wise groups (exact same structure as Excel!)
export function summarizeExpenses(expenses, allUsers = []) {
  const memberMap = new Map();
  for (const u of allUsers) {
    if (u.active) {
      memberMap.set(u.name, { employee_name: u.name, short_name: u.short_name, item_count: 0, total_spent: 0 });
    }
  }
  const dayMap = new Map();
  let grandTotal = 0;

  for (const e of expenses) {
    grandTotal += Number(e.amount || 0);
    if (!memberMap.has(e.employee_name)) {
      memberMap.set(e.employee_name, {
        employee_name: e.employee_name,
        short_name: e.employee_name.split(/\s+/)[0],
        item_count: 0,
        total_spent: 0,
      });
    }
    const mb = memberMap.get(e.employee_name);
    mb.item_count += 1;
    mb.total_spent = roundMoney(mb.total_spent + Number(e.amount || 0));

    if (!dayMap.has(e.expense_date)) {
      dayMap.set(e.expense_date, {
        date: e.expense_date,
        date_display: formatDateDDMMYYYY(e.expense_date),
        items: [],
        daily_total: 0,
      });
    }
    const dg = dayMap.get(e.expense_date);
    dg.items.push(e);
    dg.daily_total = roundMoney(dg.daily_total + Number(e.amount || 0));
  }

  const memberSummary = Array.from(memberMap.values()).filter((m) => m.item_count > 0 || allUsers.some((u) => u.name === m.employee_name));
  const dailyGroups = Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    grand_total: roundMoney(grandTotal),
    total_items: expenses.length,
    active_members: memberSummary.filter((m) => m.item_count > 0).length,
    total_days: dailyGroups.length,
    memberSummary,
    dailyGroups,
  };
}

export function formatDateDDMMYYYY(isoDate) {
  if (!isoDate) return '';
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(isoDate);
}
