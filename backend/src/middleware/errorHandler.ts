import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { ApiError, describeError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = res.locals.requestId as string | undefined;
  let status = 500;
  let body: ApiErrorBody['error'] = { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' };

  if (err instanceof ApiError) {
    status = err.status;
    body = { code: err.code, message: err.message, details: err.details };
  } else if (err instanceof ZodError) {
    status = 400;
    body = {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    };
  } else if (err instanceof multer.MulterError) {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const message =
      err.code === 'LIMIT_UNEXPECTED_FILE'
        ? `Unexpected file field "${err.field ?? ''}". Upload the image in the field named "image".`
        : err.message;
    body = { code: err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR', message };
  } else if ((err as { type?: string }).type === 'entity.too.large') {
    status = 413;
    body = { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' };
  } else if ((err as { type?: string }).type === 'entity.parse.failed') {
    status = 400;
    body = { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' };
  }

  if (status >= 500) logger.error('request failed', { requestId, path: req.path, error: describeError(err) });
  else logger.info('request rejected', { requestId, method: req.method, path: req.originalUrl.split('?')[0], status, code: body.code, message: body.message });

  res.status(status).json({ error: { ...body, requestId } } satisfies ApiErrorBody);
};
