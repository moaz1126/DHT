import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AuthTokenPayload, StaffPermission, UserRole } from '@dht/types';
import { env } from '../config/env';
import { isValidStaffPermission } from './permissions';

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEY_LENGTH = 64;
const DEFAULT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const VALID_ROLES = new Set<UserRole>([
  'patient',
  'super_admin',
  'hospital_admin',
  'physician',
  'care_agent',
  'health_authority',
]);

/**
 * Hash a plaintext password using scrypt with a random 16-byte salt.
 */
export function hashPassword(password: string): string {
  if (!password) {
    throw new Error('Password must not be empty');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

/**
 * Verify a plaintext password against a stored scrypt hash using constant-time comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) return false;

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = scryptSync(password, salt, expectedBuf.length);
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Sign a JWT-style HS256 token containing an AuthTokenPayload.
 */
export function signAuthToken(
  payload: Omit<AuthTokenPayload, 'exp'> & { exp?: number },
  ttlSeconds: number = DEFAULT_TOKEN_TTL_SECONDS
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AuthTokenPayload = {
    sub: payload.sub,
    role: payload.role,
    email: payload.email,
    exp: payload.exp ?? nowSec + ttlSeconds,
    ...(payload.hospitalId ? { hospitalId: payload.hospitalId } : {}),
    ...(Array.isArray(payload.permissions)
      ? { permissions: payload.permissions.filter((p) => isValidStaffPermission(p)) }
      : {}),
  };

  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString(
    'base64url'
  );
  const payloadB64 = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const signatureB64 = createHmac('sha256', env.authSecret)
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${signatureB64}`;
}

/**
 * Verify a JWT-style HS256 token and return its payload if valid and unexpired.
 */
export function verifyAuthToken(token: string): AuthTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = createHmac('sha256', env.authSecret)
      .update(signingInput)
      .digest('base64url');

    const actualBuf = Buffer.from(signatureB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Partial<
      AuthTokenPayload
    >;

    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      typeof decoded.email !== 'string' ||
      typeof decoded.role !== 'string' ||
      !VALID_ROLES.has(decoded.role as UserRole) ||
      typeof decoded.exp !== 'number' ||
      !Number.isFinite(decoded.exp)
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp <= nowSec) return null;

    const decodedPermissions: StaffPermission[] | undefined = Array.isArray(decoded.permissions)
      ? decoded.permissions.filter((p): p is StaffPermission => isValidStaffPermission(p))
      : undefined;

    return {
      sub: decoded.sub,
      role: decoded.role as UserRole,
      email: decoded.email,
      exp: decoded.exp,
      ...(typeof decoded.hospitalId === 'string' && decoded.hospitalId
        ? { hospitalId: decoded.hospitalId }
        : {}),
      ...(decodedPermissions ? { permissions: decodedPermissions } : {}),
    };
  } catch {
    return null;
  }
}
