import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './authMiddleware.ts';

export const OWNER_EMAIL = 'ammarakram1937@gmail.com';
export const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const MAX_SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours hard cap
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCK_STORE_PATH = path.resolve(__dirname, '..', '.security-lock.json');
const SIGNING_SECRET =
  process.env.SECURITY_LOCK_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredLockConfig {
  passwordHash: string;
  updatedAt: string;
  updatedByEmail: string;
}

interface UnlockTokenPayload {
  uid: string;
  jti: string;
  epoch: number;
  iat: number;
  exp: number;
}

interface FailedAttemptEntry {
  count: number;
  windowStart: number;
}

let lockEpoch = 1;
const activeSessions = new Map<string, { uid: string; lastActivity: number; exp: number }>();
const failedAttempts = new Map<string, FailedAttemptEntry>();

let cachedEnvSource: string | undefined;
let cachedEnvHash: string | undefined;

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length !== 16 || expected.length !== 64) {
    return false;
  }
  const actual = await scryptAsync(password, salt);
  return crypto.timingSafeEqual(actual, expected);
}

async function readStoredLockConfig(): Promise<StoredLockConfig | null> {
  try {
    const raw = await fs.readFile(LOCK_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredLockConfig>;
    if (
      typeof parsed?.passwordHash === 'string' &&
      parsed.passwordHash.startsWith('scrypt$')
    ) {
      return {
        passwordHash: parsed.passwordHash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        updatedByEmail: typeof parsed.updatedByEmail === 'string' ? parsed.updatedByEmail : OWNER_EMAIL,
      };
    }
    return null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function writeStoredLockConfig(passwordHash: string, actorEmail: string): Promise<void> {
  const payload: StoredLockConfig = {
    passwordHash,
    updatedAt: new Date().toISOString(),
    updatedByEmail: actorEmail,
  };
  await fs.writeFile(LOCK_STORE_PATH, JSON.stringify(payload, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

async function getActivePasswordHash(): Promise<{ hash: string | null; envManaged: boolean }> {
  const envPass = (process.env.APP_SECURITY_PASSWORD || '').trim();
  if (envPass.length > 0) {
    if (cachedEnvSource !== envPass || !cachedEnvHash) {
      cachedEnvSource = envPass;
      cachedEnvHash = await hashPassword(envPass);
    }
    return { hash: cachedEnvHash, envManaged: true };
  }
  const stored = await readStoredLockConfig();
  return { hash: stored?.passwordHash || null, envManaged: false };
}

export function isAuthorizedOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === OWNER_EMAIL.toLowerCase();
}

function getRateLimitKey(uid: string, ip?: string): string {
  return `${uid}:${ip || 'unknown'}`;
}

function checkRateLimit(key: string): { blocked: boolean; retryAfterMinutes?: number } {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry) return { blocked: false };
  if (now - entry.windowStart > ATTEMPT_WINDOW_MS) {
    failedAttempts.delete(key);
    return { blocked: false };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    const remainingMs = ATTEMPT_WINDOW_MS - (now - entry.windowStart);
    return {
      blocked: true,
      retryAfterMinutes: Math.max(1, Math.ceil(remainingMs / 60000)),
    };
  }
  return { blocked: false };
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || now - entry.windowStart > ATTEMPT_WINDOW_MS) {
    failedAttempts.set(key, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(key: string): void {
  failedAttempts.delete(key);
}

function signTokenPayload(payload: UnlockTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyTokenSignature(token: string): UnlockTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UnlockTokenPayload;
    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.epoch !== 'number' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function issueUnlockToken(uid: string): string {
  const now = Date.now();
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = now + MAX_SESSION_MS;
  activeSessions.set(jti, { uid, lastActivity: now, exp });
  return signTokenPayload({
    uid,
    jti,
    epoch: lockEpoch,
    iat: now,
    exp,
  });
}

function validateUnlockTokenForUid(token: string | undefined, uid: string): { valid: boolean; reason?: string } {
  if (!token) {
    return { valid: false, reason: 'Application security lock verification required.' };
  }
  const payload = verifyTokenSignature(token);
  if (!payload) {
    return { valid: false, reason: 'Invalid security unlock session.' };
  }
  if (payload.uid !== uid) {
    return { valid: false, reason: 'Security unlock session does not match signed-in account.' };
  }
  if (payload.epoch !== lockEpoch) {
    return { valid: false, reason: 'Security credentials were updated. Please unlock again.' };
  }
  const now = Date.now();
  if (now > payload.exp) {
    activeSessions.delete(payload.jti);
    return { valid: false, reason: 'Security session expired. Please unlock again.' };
  }
  const session = activeSessions.get(payload.jti);
  if (!session || session.uid !== uid) {
    return { valid: false, reason: 'Session is locked. Please verify your Application Security Password.' };
  }
  if (now - session.lastActivity > INACTIVITY_TIMEOUT_MS) {
    activeSessions.delete(payload.jti);
    return { valid: false, reason: 'Locked automatically after 5 minutes of inactivity.' };
  }
  session.lastActivity = now;
  return { valid: true };
}

export function revokeSecurityToken(token: string | undefined): void {
  if (!token) return;
  const payload = verifyTokenSignature(token);
  if (payload) {
    activeSessions.delete(payload.jti);
  }
}

export async function getSecurityLockStatus(req: AuthenticatedRequest): Promise<{
  configured: boolean;
  envManaged: boolean;
  isOwner: boolean;
  unlocked: boolean;
  inactivityTimeoutMs: number;
}> {
  const { hash, envManaged } = await getActivePasswordHash();
  const token = req.header('x-security-token')?.trim();
  const uid = req.user?.uid || '';
  const check = uid ? validateUnlockTokenForUid(token, uid) : { valid: false };
  return {
    configured: Boolean(hash),
    envManaged,
    isOwner: isAuthorizedOwnerEmail(req.user?.email),
    unlocked: check.valid,
    inactivityTimeoutMs: INACTIVITY_TIMEOUT_MS,
  };
}

export async function setupInitialSecurityPassword(
  req: AuthenticatedRequest,
  password: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!req.user || !isAuthorizedOwnerEmail(req.user.email)) {
    return {
      status: 403,
      body: { error: 'Only the authorized AL-MAKAH MOTORS owner can initialize the security password.' },
    };
  }

  const { hash, envManaged } = await getActivePasswordHash();
  if (envManaged || hash) {
    return {
      status: 409,
      body: {
        error: 'Application Security Password is already configured.',
        alreadyConfigured: true,
      },
    };
  }

  if (typeof password !== 'string' || password.trim().length < 8 || password.length > 128) {
    return {
      status: 400,
      body: { error: 'Security password must be between 8 and 128 characters.' },
    };
  }

  const newHash = await hashPassword(password);
  await writeStoredLockConfig(newHash, req.user.email || OWNER_EMAIL);
  const unlockToken = issueUnlockToken(req.user.uid);
  return {
    status: 200,
    body: {
      unlockToken,
      inactivityTimeoutMs: INACTIVITY_TIMEOUT_MS,
    },
  };
}

export async function verifySecurityPassword(
  req: AuthenticatedRequest,
  password: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!req.user) {
    return { status: 401, body: { error: 'Authentication required.' } };
  }

  const rateKey = getRateLimitKey(req.user.uid, req.ip);
  const limit = checkRateLimit(rateKey);
  if (limit.blocked) {
    return {
      status: 429,
      body: {
        error: `Too many failed attempts. Please wait ${limit.retryAfterMinutes} minute(s) before trying again.`,
      },
    };
  }

  const { hash } = await getActivePasswordHash();
  if (!hash) {
    return {
      status: 400,
      body: { error: 'Security password has not been configured by the owner yet.' },
    };
  }

  if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
    recordFailedAttempt(rateKey);
    return { status: 401, body: { error: 'Invalid Application Security Password.' } };
  }

  const ok = await verifyPasswordHash(password, hash);
  if (!ok) {
    recordFailedAttempt(rateKey);
    return { status: 401, body: { error: 'Invalid Application Security Password.' } };
  }

  clearFailedAttempts(rateKey);
  const unlockToken = issueUnlockToken(req.user.uid);
  return {
    status: 200,
    body: {
      unlockToken,
      inactivityTimeoutMs: INACTIVITY_TIMEOUT_MS,
    },
  };
}

export async function changeSecurityPassword(
  req: AuthenticatedRequest,
  currentPassword: unknown,
  newPassword: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!req.user || !isAuthorizedOwnerEmail(req.user.email)) {
    return {
      status: 403,
      body: { error: 'Only the authorized AL-MAKAH MOTORS owner can change the security password.' },
    };
  }

  const rateKey = getRateLimitKey(req.user.uid, req.ip);
  const limit = checkRateLimit(rateKey);
  if (limit.blocked) {
    return {
      status: 429,
      body: {
        error: `Too many failed attempts. Please wait ${limit.retryAfterMinutes} minute(s) before trying again.`,
      },
    };
  }

  const { hash, envManaged } = await getActivePasswordHash();
  if (envManaged) {
    return {
      status: 409,
      body: {
        error:
          'Security password is currently managed by the APP_SECURITY_PASSWORD environment secret. Update it in Secrets.',
      },
    };
  }
  if (!hash) {
    return {
      status: 400,
      body: { error: 'Security password is not initialized yet.' },
    };
  }

  if (typeof currentPassword !== 'string' || currentPassword.length === 0 || currentPassword.length > 128) {
    recordFailedAttempt(rateKey);
    return { status: 401, body: { error: 'Current security password is incorrect.' } };
  }

  const matches = await verifyPasswordHash(currentPassword, hash);
  if (!matches) {
    recordFailedAttempt(rateKey);
    return { status: 401, body: { error: 'Current security password is incorrect.' } };
  }

  if (typeof newPassword !== 'string' || newPassword.trim().length < 8 || newPassword.length > 128) {
    return {
      status: 400,
      body: { error: 'New security password must be between 8 and 128 characters.' },
    };
  }

  if (newPassword === currentPassword) {
    return {
      status: 400,
      body: { error: 'New security password must be different from your current password.' },
    };
  }

  clearFailedAttempts(rateKey);
  const nextHash = await hashPassword(newPassword);
  await writeStoredLockConfig(nextHash, req.user.email || OWNER_EMAIL);

  // Invalidate all prior unlock tokens across active sessions
  lockEpoch += 1;
  activeSessions.clear();

  return {
    status: 200,
    body: {
      message: 'Application Security Password updated. Please unlock with your new password.',
    },
  };
}

export function requireSecurityUnlock(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = req.header('x-security-token')?.trim();
  const check = validateUnlockTokenForUid(token, req.user.uid);
  if (!check.valid) {
    res.status(401).json({
      error: check.reason || 'Application security verification required.',
      code: 'SECURITY_LOCK_REQUIRED',
    });
    return;
  }

  next();
}
