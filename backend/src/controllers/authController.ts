import { asyncHandler } from '../utils/asyncHandler.js';
import * as auth from '../services/authService.js';
import * as users from '../services/userService.js';

export const register = asyncHandler(async (req, res) => { res.status(201).json(await auth.register(req.body)); });
export const login = asyncHandler(async (req, res) => { res.json(await auth.login(req.body.identifier, req.body.password)); });
export const refresh = asyncHandler(async (req, res) => { res.json(await auth.refresh(req.body.refreshToken)); });
export const logout = asyncHandler(async (req, res) => { await auth.logout(req.body.refreshToken); res.status(204).end(); });
export const me = asyncHandler(async (req, res) => { res.json({ user: await users.getUserById(req.auth!.userId) }); });
export const updateMe = asyncHandler(async (req, res) => { res.json({ user: await users.updateProfile(req.auth!.userId, req.body) }); });
export const sports = asyncHandler(async (_req, res) => { res.json({ sports: await users.listSports() }); });
export const changePassword = asyncHandler(async (req, res) => {
  await auth.changePassword(req.auth!.userId, req.body.currentPassword, req.body.newPassword);
  res.status(204).end();
});
