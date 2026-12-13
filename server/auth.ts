import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { parseCsv } from './csv.ts';
import { getDb } from './db.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_USERS_CSV_PATH = path.join(DATA_DIR, 'usuarios.csv');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface AuthUserRecord {
  id: string;
  username: string;
  passwordHash: string;
  role: 'admin';
  createdAt: string;
}

export interface SessionPayload {
  sub: string;
  username: string;
  role: 'admin';
  jti: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: SessionPayload;
}

const revokedTokenIds = new Set<string>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!password) return null;
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return { username, password };
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function migrateLegacyUsersIfNeeded(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) return;
  if (!fs.existsSync(LEGACY_USERS_CSV_PATH)) return;

  try {
    const raw = fs.readFileSync(LEGACY_USERS_CSV_PATH, 'utf-8');
    const rows = parseCsv(raw);
    if (rows.length === 0) return;

    const insertStmt = db.prepare(
      'INSERT OR IGNORE INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    const tx = db.transaction((items: Record<string, string>[]) => {
      for (const r of items) {
        if (!r.username || !r.passwordHash) continue;
        insertStmt.run(
          r.id || `usr-${crypto.randomUUID().slice(0, 8)}`,
          r.username,
          r.passwordHash,
          r.role || 'admin',
          r.createdAt || new Date().toISOString()
        );
      }
    });
    tx(rows);
  } catch {
    // ignore malformed legacy file
  }
}

function listUsers(): AuthUserRecord[] {
  migrateLegacyUsersIfNeeded();
  const db = getDb();
  const rows = db
    .prepare('SELECT id, username, password_hash, role, created_at FROM users')
    .all() as Array<{
    id: string;
    username: string;
    password_hash: string;
    role: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    passwordHash: r.password_hash,
    role: 'admin',
    createdAt: r.created_at,
  }));
}

function findUserByUsername(username: string): AuthUserRecord | null {
  migrateLegacyUsersIfNeeded();
  const db = getDb();
  const row = db
    .prepare(
      'SELECT id, username, password_hash, role, created_at FROM users WHERE LOWER(username) = LOWER(?)'
    )
    .get(username) as
    | {
        id: string;
        username: string;
        password_hash: string;
        role: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: 'admin',
    createdAt: row.created_at,
  };
}

function findUserById(id: string): AuthUserRecord | null {
  migrateLegacyUsersIfNeeded();
  const db = getDb();
  const row = db
    .prepare('SELECT id, username, password_hash, role, created_at FROM users WHERE id = ?')
    .get(id) as
    | {
        id: string;
        username: string;
        password_hash: string;
        role: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: 'admin',
    createdAt: row.created_at,
  };
}

export function issueSessionToken(user: { id: string; username: string; role: 'admin' }): string {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!payload.exp || Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 0, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  return entry.count < 10;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Inicie sesión para acceder a los datos.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesión inválida o expirada. Vuelva a iniciar sesión.' });
    return;
  }
  req.user = payload;
  next();
}

export async function getAuthStatusHandler(_req: Request, res: Response): Promise<void> {
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    res.json({ configured: true, envManaged: true });
    return;
  }
  const users = listUsers();
  res.json({ configured: users.length > 0, envManaged: false });
}

export async function setupAdminHandler(req: Request, res: Response): Promise<void> {
  if (getEnvAdminCredentials()) {
    res.status(403).json({
      error: 'Las credenciales de administrador ya están configuradas en el servidor.',
    });
    return;
  }

  const existing = listUsers();
  if (existing.length > 0) {
    res.status(409).json({
      error: 'El usuario administrador ya fue configurado. Utilice el formulario de inicio de sesión.',
    });
    return;
  }

  const { username, password } = (req.body || {}) as {
    username?: string;
    password?: string;
  };

  const cleanUser = (username || '').trim();
  if (cleanUser.length < 3 || cleanUser.length > 50) {
    res.status(400).json({
      error: 'El nombre de usuario debe tener entre 3 y 50 caracteres.',
    });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({
      error: 'La contraseña debe tener al menos 8 caracteres.',
    });
    return;
  }

  const record: AuthUserRecord = {
    id: `usr-${crypto.randomUUID().slice(0, 8)}`,
    username: cleanUser,
    passwordHash: hashPassword(password),
    role: 'admin',
    createdAt: new Date().toISOString(),
  };

  const db = getDb();
  db.prepare(
    'INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(record.id, record.username, record.passwordHash, record.role, record.createdAt);

  const token = issueSessionToken({ id: record.id, username: record.username, role: 'admin' });
  res.status(201).json({
    token,
    user: { username: record.username, role: record.role, envManaged: false },
  });
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({
      error: 'Demasiados intentos fallidos. Espere 5 minutos antes de intentar nuevamente.',
    });
    return;
  }

  const { username, password } = (req.body || {}) as {
    username?: string;
    password?: string;
  };

  if (!username?.trim() || !password) {
    res.status(400).json({ error: 'Ingrese su usuario y contraseña.' });
    return;
  }

  const cleanUser = username.trim();
  const envCreds = getEnvAdminCredentials();

  if (envCreds) {
    const userOk = timingSafeStringEqual(cleanUser.toLowerCase(), envCreds.username.toLowerCase());
    const passOk = timingSafeStringEqual(password, envCreds.password);
    if (!userOk || !passOk) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      return;
    }
    clearAttempts(ip);
    const token = issueSessionToken({
      id: 'env-admin',
      username: envCreds.username,
      role: 'admin',
    });
    res.json({
      token,
      user: { username: envCreds.username, role: 'admin', envManaged: true },
    });
    return;
  }

  const users = listUsers();
  if (users.length === 0) {
    res.status(409).json({
      error: 'No hay administrador configurado. Complete la configuración inicial primero.',
    });
    return;
  }

  const matched = findUserByUsername(cleanUser);
  if (!matched || !verifyPassword(password, matched.passwordHash)) {
    recordFailedAttempt(ip);
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }

  clearAttempts(ip);
  const token = issueSessionToken({
    id: matched.id,
    username: matched.username,
    role: matched.role,
  });
  res.json({
    token,
    user: { username: matched.username, role: matched.role, envManaged: false },
  });
}

export function logoutHandler(req: AuthenticatedRequest, res: Response): void {
  if (req.user?.jti) {
    revokedTokenIds.add(req.user.jti);
  }
  res.json({ ok: true });
}

export function meHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ error: 'No autenticado.' });
    return;
  }
  res.json({
    username: req.user.username,
    role: req.user.role,
    envManaged: Boolean(getEnvAdminCredentials()),
  });
}

export async function changePasswordHandler(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'No autenticado.' });
    return;
  }
  if (getEnvAdminCredentials()) {
    res.status(400).json({
      error:
        'La contraseña está administrada mediante variables de entorno del servidor (ADMIN_PASSWORD).',
    });
    return;
  }

  const { currentPassword, newPassword } = (req.body || {}) as {
    currentPassword?: string;
    newPassword?: string;
  };

  if (!currentPassword || !newPassword || newPassword.length < 8) {
    res.status(400).json({
      error: 'Ingrese la contraseña actual y una nueva contraseña de al menos 8 caracteres.',
    });
    return;
  }

  const user = findUserById(req.user.sub);
  if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
    res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
    return;
  }

  const db = getDb();
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    user.id
  );
  res.json({ ok: true });
}
