import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
};

// Postgres error codes we translate into friendly responses.
const PG: Record<string, [number, string, string]> = {
  '23505': [409, 'CONFLICT', 'That already exists'],
  '23503': [409, 'REFERENCE_ERROR', 'A related record does not exist'],
  '23514': [400, 'BAD_REQUEST', 'A value is not allowed'],
  '23P01': [409, 'CONFLICT', 'That conflicts with an existing record'],
  '22P02': [400, 'BAD_REQUEST', 'Invalid identifier format'],
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the highlighted fields',
        details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      },
    });
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Request body is not valid JSON' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Request is too large' } });
  }
  if (err?.code && PG[err.code]) {
    const [status, code, message] = PG[err.code];
    return res.status(status).json({ error: { code, message } });
  }
  logger.error({ err, path: req.path }, 'unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
};
