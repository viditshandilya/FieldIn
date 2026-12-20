import { asyncHandler } from '../utils/asyncHandler.js';
import * as auth from '../services/authService.js';
import * as users from '../services/userService.js';

import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { unauthorized } from '../utils/errors.js';

// ---- refresh token cookie ----
// The web app's refresh token lives in an HttpOnly cookie: page scripts (and so any future XSS bug) cannot read or steal it.
// It is only sent to /api/auth, SameSite=Strict (other sites cannot trigger it), and Secure on https.
const COOKIE = 'fieldin_rt';
const cookieOpts = (maxAgeMs?: number) => ({ httpOnly: true, sameSite: 'strict' as const, secure: env.PUBLIC_URL.startsWith('https://'), path: '/api/auth', ...(maxAgeMs ? { maxAge: maxAgeMs } : {}) });
const readCookie = (req: Request) => (String(req.headers.cookie || '').match(/(?:^|;\s*)fieldin_rt=([^;]+)/)?.[1]) || undefined;
/** Our web app says so with this header; then the token travels only in the cookie and never in the JSON body. */
const isWebApp = (req: Request) => req.headers['x-fieldin-web'] === '1';
function sendSession(req: Request, res: Response, status: number, session: any) {
  if (session?.refreshToken) {
    res.cookie(COOKIE, session.refreshToken, cookieOpts(Math.max(0, new Date(session.refreshExpiresAt).getTime() - Date.now())));
    if (isWebApp(req)) { const { refreshToken: _t, ...rest } = session; session = rest; }
  }
  res.status(status).json(session);
}

export const register = asyncHandler(async (req, res) => { sendSession(req, res, 201, await auth.register(req.body)); });
export const google = asyncHandler(async (req, res) => { sendSession(req, res, 200, await auth.googleLogin(String(req.body?.credential || '').slice(0, 4096))); });
export const login = asyncHandler(async (req, res) => { sendSession(req, res, 200, await auth.login(req.body.identifier, req.body.password)); });
export const refresh = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken ?? readCookie(req);
  if (!token) throw unauthorized('No session to refresh');
  try { sendSession(req, res, 200, await auth.refresh(token)); } catch (e) { res.clearCookie(COOKIE, cookieOpts()); throw e; }
});
export const logout = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken ?? readCookie(req);
  if (token) await auth.logout(token);
  res.clearCookie(COOKIE, cookieOpts()); res.status(204).end();
});
export const me = asyncHandler(async (req, res) => { res.json({ user: await users.getUserById(req.auth!.userId) }); });
export const updateMe = asyncHandler(async (req, res) => { res.json({ user: await users.updateProfile(req.auth!.userId, req.body) }); });
export const sports = asyncHandler(async (_req, res) => { res.json({ sports: await users.listSports() }); });
export const changePassword = asyncHandler(async (req, res) => {
  await auth.changePassword(req.auth!.userId, req.body.currentPassword, req.body.newPassword);
  res.status(204).end();
});
