import type { Request, Response, NextFunction } from 'express';

// PostgreSQL cannot store a NUL character in text, so one in a search box or a form field used to end as a 500 error.
// Remove it from every string in the query string and JSON body before any route sees it.
const clean = (v: unknown, depth = 0): unknown => {
  if (typeof v === 'string') return v.includes('\0') ? v.replaceAll('\0', '') : v;
  if (depth > 8 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = clean(v[i], depth + 1); return v; }
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) o[k] = clean(o[k], depth + 1);
  return o;
};

export function stripNul(req: Request, _res: Response, next: NextFunction) {
  if (req.query) clean(req.query);
  if (req.body && typeof req.body === 'object') clean(req.body);
  next();
}
