import pino from 'pino';
import { env, isProd, isTest } from '../config/env';

/** Never log personal data or secrets: these paths are hidden in every log line. */
const redact = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.tempPassword',
  '*.code',
  '*.otpCode',
  '*.phone',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
];

export const logger = pino({
  level: isTest ? 'silent' : env.LOG_LEVEL,
  redact: { paths: redact, censor: '[hidden]' },
  ...(isProd || isTest ? {} : { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } } }),
});
