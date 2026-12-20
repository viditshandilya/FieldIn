import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

export const validateBody = (schema: ZodTypeAny): RequestHandler => (req, _res, next) => {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) return next(r.error);
  req.body = r.data;
  next();
};
export const validateQuery = (schema: ZodTypeAny): RequestHandler => (req, _res, next) => {
  const r = schema.safeParse(req.query);
  if (!r.success) return next(r.error);
  (req as any).validatedQuery = r.data;
  next();
};
