import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { ACCOUNT_STATUSES, ROLES } from '../constants/roles.js';
import { httpError } from '../utils/httpError.js';
import { toSafeUser } from '../utils/safeUser.js';
import { comparePassword, hashPassword } from '../utils/password.js';

const dummyPasswordHash = hashPassword(randomBytes(32).toString('hex'));

function secretMatches(supplied, configured) {
  if (typeof supplied !== 'string' || !configured) return false;
  const suppliedHash = createHash('sha256').update(supplied.trim()).digest();
  const configuredHash = createHash('sha256').update(configured).digest();
  return timingSafeEqual(suppliedHash, configuredHash);
}

async function createEmployee(data, role) {
  const password = await hashPassword(data.password);
  const user = await User.create({ ...data, password, role, status: ACCOUNT_STATUSES.ACTIVE });
  return toSafeUser(user);
}

export async function bootstrapAdmin(data, suppliedSecret) {
  if (!env.adminSetupSecret || Buffer.byteLength(env.adminSetupSecret, 'utf8') < 32) {
    throw httpError(503, 'Admin bootstrap is not configured.');
  }
  if (!secretMatches(suppliedSecret, env.adminSetupSecret)) {
    throw httpError(401, 'Invalid setup credentials.');
  }

  if (await User.exists({ role: ROLES.ADMIN })) {
    throw httpError(409, 'The Admin account has already been initialized.');
  }

  return createEmployee(data, ROLES.ADMIN);
}

export async function login({ email, password }) {
  if (!env.jwtSecret) throw httpError(500, 'Authentication is not configured.');

  const user = await User.findOne({ email, deletedAt: { $exists: false } })
    .select('+password +tokenVersion');
  const passwordHash = user ? user.password : await dummyPasswordHash;
  const passwordMatches = await comparePassword(password, passwordHash);

  if (!user || user.status !== ACCOUNT_STATUSES.ACTIVE || !passwordMatches) {
    throw httpError(401, 'Invalid email or password.');
  }

  const token = jwt.sign({ role: user.role, tokenVersion: user.tokenVersion }, env.jwtSecret, {
    algorithm: 'HS256',
    subject: user._id.toString(),
    expiresIn: env.jwtExpiresIn
  });

  return { token, user: toSafeUser(user) };
}
