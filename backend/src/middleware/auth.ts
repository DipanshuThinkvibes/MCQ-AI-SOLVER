import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from '../utils/errors.js';

/**
 * Authentication-ready hook. When API_ACCESS_TOKEN is configured, requests must send
 * "Authorization: Bearer <token>". Swap this for JWT/OAuth verification later.
 */
export function createAuthMiddleware(token: string | undefined): RequestHandler {
  if (!token) return (_req, _res, next) => next();
  const expected = Buffer.from(token);
  return (req, _res, next) => {
    const header = req.header('authorization') ?? '';
    const supplied = Buffer.from(header.replace(/^Bearer\s+/i, ''));
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid access token.'));
    }
    next();
  };
}
