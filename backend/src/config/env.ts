import fs from 'node:fs';
import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

// Load ./.env (when run from repo root) and ../.env (when run from backend/).
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WORKERS: z.coerce.number().min(1).max(64).default(1),   // app processes; set to CPU count in production
  DB_POOL_MAX: z.coerce.number().min(2).max(200).default(20), // per process. workers x this must stay under Postgres max_connections
  TRUST_PROXY_HOPS: z.coerce.number().min(0).max(5).default(1), // proxies in front of the app: 1 = Render only, 2 = Cloudflare + Render
  LOG_LEVEL: z.enum(['silent','fatal','error','warn','info','debug']).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().url(),
  TEST_DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  BCRYPT_ROUNDS: z.coerce.number().min(4).max(15).default(12),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().default(1500),          // per IP, for visitors who are not logged in
  RATE_LIMIT_USER_MAX: z.coerce.number().default(900),       // per logged-in user (a whole campus behind one IP must not block each other)
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(100),       // login/register/refresh calls per IP per window (shared Wi-Fi / mobile carrier IPs)
  LOGIN_FAIL_MAX: z.coerce.number().default(10),             // wrong-password attempts per ACCOUNT per window, from anywhere
  HEAVY_RATE_LIMIT_MAX: z.coerce.number().default(20),       // PDF export etc., per user per window
  STATIC_DIR: z.string().default(fs.existsSync(path.resolve(process.cwd(), '../dist/index.html')) ? path.resolve(process.cwd(), '../dist') : path.resolve(process.cwd(), '../frontend')), // dist = optimised build (npm run build:dist)
  GOOGLE_CLIENT_ID: z.string().default(''),
  // AI assistant (optional). Without ANTHROPIC_API_KEY the assistant still works in a simpler rule-based mode.
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('claude-haiku-5-5'),
  GROQ_API_KEY: z.string().optional(),                                // optional: use Groq (fast, free tier) instead of Anthropic
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  AI_PROVIDER: z.enum(['anthropic', 'groq']).optional(),             // only needed if both keys are set; default is Anthropic
  AI_DAILY_CALL_LIMIT: z.coerce.number().int().min(0).default(3000), // hard cap on model calls per day (IST) = a cost ceiling
  AI_USER_LIMIT: z.coerce.number().int().min(1).default(20),          // chat messages per person per 10 minutes
  PUBLIC_URL: z.string().default('http://localhost:4000'),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['console', 'resend', 'smtp', 'brevo']).default('console'),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(), // gets the 'new venue owner needs approval' email
  SMS_PROVIDER: z.enum(['console', 'msg91', 'twilio']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(), MSG91_TEMPLATE_ID: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(), TWILIO_AUTH_TOKEN: z.string().optional(), TWILIO_FROM: z.string().optional(),
  EMAIL_FROM: z.string().default('FieldIn <onboarding@resend.dev>'),
  REQUIRE_VERIFIED_EMAIL: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  UPLOAD_DIR: z.string().default('./uploads'),
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
  BOOKING_HOLD_MIN: z.coerce.number().default(10),
  // What happens to the money when a booking is cancelled in time. CREDIT_ONLY: it becomes FieldIn credit used on the next booking.
  // CHOICE: the person may pick credit or a refund to the original payment method.
  CANCEL_REFUND_MODE: z.enum(['CREDIT_ONLY', 'CHOICE']).default('CREDIT_ONLY'),
  SPLIT_HOLD_MIN: z.coerce.number().default(60),
  ADVANCE_HOLD_MIN: z.coerce.number().default(45),            // time to pay the half-payment advance to the venue's UPI
  // FieldIn's own money for Sudoku % and coupons per calendar month (IST). When it is used up, those rewards pause until next month. Default Rs 5,000.
  PROMO_BUDGET_PAISE: z.coerce.number().int().min(0).default(500_000),
  MIGRATIONS_DIR: z.string().default(path.resolve(process.cwd(), '../database/migrations')),
});

const SECRET_CMD = `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`;
const HOW: Record<string, string> = {
  DATABASE_URL: 'Where your PostgreSQL lives. Local Docker: postgres://fieldin:fieldin_dev@localhost:5432/fieldin  (copy .env.example to .env to get this).',
  JWT_ACCESS_SECRET: `A long random secret (32+ characters). Make one by running:  ${SECRET_CMD}`,
};
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('\nFieldIn cannot start because the settings (.env file) are incomplete:\n');
  for (const issue of parsed.error.issues) {
    const name = String(issue.path[0] ?? '');
    const missing = process.env[name] === undefined || process.env[name] === '';
    console.error(`  x ${name}: ${missing ? 'is MISSING' : issue.message}`);
    if (HOW[name]) console.error(`    -> ${HOW[name]}`);
  }
  console.error('\nFix: copy .env.example to .env (Windows: copy .env.example .env), then edit the lines above. Full list: .env.example\n');
  process.exit(1);
}
if (parsed.data.NODE_ENV === 'production' && /change-me|dev-only/.test(parsed.data.JWT_ACCESS_SECRET)) {
  console.error('Refusing to start in production with a development JWT_ACCESS_SECRET. Generate a random one.');
  process.exit(1);
}

if (parsed.data.PAYMENT_PROVIDER === 'razorpay' && !(parsed.data.RAZORPAY_KEY_ID && parsed.data.RAZORPAY_KEY_SECRET && parsed.data.RAZORPAY_WEBHOOK_SECRET)) {
  console.error('PAYMENT_PROVIDER=razorpay needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET.');
  process.exit(1);
}

if (parsed.data.EMAIL_PROVIDER === 'resend' && !parsed.data.RESEND_API_KEY) {
  console.error('EMAIL_PROVIDER=resend needs RESEND_API_KEY.');
  process.exit(1);
}

if (parsed.data.EMAIL_PROVIDER === 'brevo' && !parsed.data.BREVO_API_KEY) {
  console.error('EMAIL_PROVIDER=brevo needs BREVO_API_KEY.');
  process.exit(1);
}

if (parsed.data.EMAIL_PROVIDER === 'smtp' && !(parsed.data.SMTP_USER && parsed.data.SMTP_PASS)) {
  console.error('EMAIL_PROVIDER=smtp needs SMTP_USER and SMTP_PASS (for Gmail: your address and a 16-letter App Password).');
  process.exit(1);
}

if (parsed.data.SMS_PROVIDER === 'msg91' && !(parsed.data.MSG91_AUTH_KEY && parsed.data.MSG91_TEMPLATE_ID)) {
  console.error('SMS_PROVIDER=msg91 needs MSG91_AUTH_KEY and MSG91_TEMPLATE_ID.');
  process.exit(1);
}
if (parsed.data.SMS_PROVIDER === 'twilio' && !(parsed.data.TWILIO_ACCOUNT_SID && parsed.data.TWILIO_AUTH_TOKEN && parsed.data.TWILIO_FROM)) {
  console.error('SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM.');
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
