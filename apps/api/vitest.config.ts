import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup-db.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: 'forks',
    env: {
      NODE_ENV: 'test',
      MONGO_URL: 'mongodb://placeholder-set-by-global-setup',
      JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
      JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef012345678',
      OTP_HMAC_SECRET: 'test-otp-hmac-secret-0123456789abcdef01234567',
      QUEUE_DRIVER: 'inline',
      RATE_LIMIT_STORE: 'memory',
      LOG_LEVEL: 'silent',
    },
  },
});
