import { z } from 'zod';
import { cleanText, normalizeMobile } from '../utils/sanitize.js';
import { isDisposableEmail } from '../utils/disposableEmail.js';

// Only https image links: blocks javascript:/data:/http: URLs and mixed content.
export const httpsUrl = z.string().trim().max(500).url().refine((u) => /^https:\/\//i.test(u), 'Use a secure https:// link');

// Passwords that satisfy "8 chars + letter + number" yet are guessed in the first minute of any attack.
const COMMON = new Set(['password1', 'password12', 'password123', 'password1234', 'passw0rd', 'passw0rd1', 'qwerty123', 'qwerty1234', 'qwertyuiop1', 'iloveyou1', 'iloveyou123', 'welcome1', 'welcome123', 'admin123', 'admin1234', 'letmein123', 'abc12345', 'abcd1234', 'abcd12345', '12345678a', 'a1234567', 'a12345678', 'india123', 'india@123', 'jaipur123', 'cricket123', 'football123', 'fieldin123', 'changeme1', 'monkey123', 'dragon123', 'football1', 'cricket1', 'sunshine1', 'princess1']);
export const strongPassword = z.string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number')
  .refine((p) => !COMMON.has(p.toLowerCase()), 'That password is too common. Pick something harder to guess')
  .refine((p) => new Set(p).size >= 4, 'Password is too simple: use more different characters');

const text = (min: number, max: number) =>
  z.string().transform(cleanText).pipe(z.string().min(min).max(max));

export const mobileSchema = z
  .string()
  .transform(normalizeMobile)
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

export const registerSchema = z.object({
  fullName: text(2, 100),
  email: z.string().trim().toLowerCase().email().max(254).refine((e) => !isDisposableEmail(e), 'Please use your real email address. Temporary email services are not allowed'),
  mobile: mobileSchema,
  password: strongPassword,
  city: text(2, 80),
  area: text(2, 80),
  sports: z.array(z.string().trim().toLowerCase()).max(10).default([]),
  referralCode: z.string().trim().min(4).max(12).optional(),
  accountType: z.enum(['PLAYER', 'VENUE_OWNER']).default('PLAYER'), // venue owners sign up here too and go straight to their dashboard
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(254), // email or mobile
  password: z.string().min(1).max(72),
});

// The web app keeps its refresh token in an HttpOnly cookie (JavaScript cannot read it), so the body may be empty. API clients can still send it in the body.
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200).optional() });

export const updateProfileSchema = z
  .object({
    fullName: text(2, 100),
    bio: z.string().transform(cleanText).pipe(z.string().max(500)),
    city: text(2, 80),
    area: text(2, 80),
    avatarUrl: httpsUrl.nullable(),
    skillLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO']),
    gender: z.enum(['FEMALE', 'MALE', 'OTHER']).nullable(),      // optional and self-declared
    preferredPosition: z.string().transform(cleanText).pipe(z.string().max(60)),
    playingStyle: z.string().transform(cleanText).pipe(z.string().max(120)),
    availability: z.array(z.enum(['WEEKDAY_MORNING', 'WEEKDAY_EVENING', 'WEEKEND_MORNING', 'WEEKEND_EVENING'])).max(4),
    sports: z.array(z.string().trim().toLowerCase()).max(10),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, 'Provide at least one field to update');

export const languageSchema = z.object({ language: z.string().regex(/^[a-z]{2,3}$/) });
