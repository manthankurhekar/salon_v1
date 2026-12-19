import { z } from 'zod';

const flag = z
  .enum(['true', 'false', '1', '0', ''])
  .default('false')
  .transform((v) => v === 'true' || v === '1');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // hosts like Render tell the app which port to use in PORT
    API_PORT: z.coerce.number().int().default(Number(process.env.PORT) || 4000),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    MONGO_URL: z.string().min(1, 'MONGO_URL is required'),
    REDIS_URL: z.string().default('redis://127.0.0.1:6390'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    OTP_HMAC_SECRET: z.string().min(32, 'OTP_HMAC_SECRET must be at least 32 characters'),
    OTP_PROVIDER: z.enum(['console']).default('console'),
    MESSAGING_PROVIDER: z.enum(['console', 'whatsapp', 'sms']).default('console'),
    WHATSAPP_ENABLED: flag,
    WHATSAPP_TOKEN: z.string().default(''),
    WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
    SMS_ENABLED: flag,
    SMS_API_KEY: z.string().default(''),
    PAYMENTS_PROVIDER: z.enum(['dummy', 'razorpay']).default('dummy'),
    RAZORPAY_KEY_ID: z.string().default(''),
    RAZORPAY_KEY_SECRET: z.string().default(''),
    RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
    /** bullmq = Redis + separate worker; local = jobs run inside the API process (one server, no Redis); inline = tests */
    QUEUE_DRIVER: z.enum(['bullmq', 'local', 'inline']).default('bullmq'),
    RATE_LIMIT_STORE: z.enum(['redis', 'memory']).default('redis'),
    /** Express 'trust proxy': which proxy may set X-Forwarded-For. 'loopback' = only a proxy on this machine (Vite in dev). */
    TRUST_PROXY: z.string().default('loopback'),
    /**
     * Public demo: login codes are shown on screen and messages are printed to the log, even in production.
     * Anyone can log in as any phone number. Never turn this on for real customers.
     */
    DEMO_MODE: flag,
    /** Serve the built web app (apps/web/dist) from the API, so site and API share one address (needed for login cookies). */
    WEB_DIST_DIR: z.string().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV === 'production') {
      if (e.OTP_PROVIDER === 'console' && !e.DEMO_MODE) {
        ctx.addIssue({ code: 'custom', message: 'OTP_PROVIDER=console is not allowed in production (unless DEMO_MODE=true)' });
      }
      for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'OTP_HMAC_SECRET'] as const) {
        if (e[k].startsWith('change-me')) ctx.addIssue({ code: 'custom', message: `${k} still has the example value` });
      }
    }
    if (e.WHATSAPP_ENABLED && (!e.WHATSAPP_TOKEN || !e.WHATSAPP_PHONE_NUMBER_ID)) {
      ctx.addIssue({ code: 'custom', message: 'WHATSAPP_ENABLED=true needs WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID' });
    }
    if (e.PAYMENTS_PROVIDER === 'razorpay' && (!e.RAZORPAY_KEY_ID || !e.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({ code: 'custom', message: 'PAYMENTS_PROVIDER=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET' });
    }
  });

export type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`).join('\n');
    // Fail fast: never start with missing or weak secrets.
    throw new Error(`Invalid environment configuration:\n${lines}\nCopy .env.example to .env and fill it in.`);
  }
  return parsed.data;
}

export const env: Env = load();
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
