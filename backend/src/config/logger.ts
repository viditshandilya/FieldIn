import pino from 'pino';
import { env, isTest } from './env.js';

export const logger = pino({
  level: env.LOG_LEVEL ?? (isTest ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: ['req.headers.authorization', 'req.headers.cookie'],
});
