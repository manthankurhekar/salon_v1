import {
  loginBody,
  otpRequestBody,
  otpVerifyBody,
  ownerRegisterBody,
  passwordChangeBody,
  passwordForgotBody,
  passwordResetBody,
  refreshBody,
} from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { authenticate, requireRole } from '../../middleware/auth';
import { loginAccountLimiter, loginLimiter, otpLimiter } from '../../middleware/rateLimit';
import * as c from './auth.controller';

const tag = 'Auth';
export const authRouter = new ApiRouter()
  .route({ method: 'post', path: '/auth/otp/request', tag, summary: 'Send a 6-digit OTP to an Indian mobile', middleware: [otpLimiter], schemas: { body: otpRequestBody }, handler: c.requestOtp })
  .route({ method: 'post', path: '/auth/otp/verify', tag, summary: 'Customer login with OTP (creates the account on first login, saves consent)', middleware: [loginLimiter], schemas: { body: otpVerifyBody }, handler: c.verifyOtp })
  .route({ method: 'post', path: '/auth/owner/register', tag, summary: 'Salon owner sign-up (phone confirmed by OTP)', middleware: [loginLimiter], schemas: { body: ownerRegisterBody }, status: 201, handler: c.ownerRegister })
  .route({ method: 'post', path: '/auth/login', tag, summary: 'Owner/staff login with email or phone + password', middleware: [loginLimiter, loginAccountLimiter], schemas: { body: loginBody }, handler: c.login })
  .route({ method: 'post', path: '/auth/refresh', tag, summary: 'Rotate the refresh cookie and get a new access token', schemas: { body: refreshBody }, handler: c.refresh })
  .route({ method: 'post', path: '/auth/logout', tag, summary: 'End the session for a realm', schemas: { body: refreshBody }, handler: c.logout })
  .route({ method: 'post', path: '/auth/password', tag, summary: 'Change password (owner/staff)', secure: true, middleware: [authenticate, requireRole('owner', 'staff', 'admin')], schemas: { body: passwordChangeBody }, handler: c.changePassword })
  .route({ method: 'post', path: '/auth/password/forgot', tag, summary: 'Send a password-reset OTP to the business phone', middleware: [otpLimiter], schemas: { body: passwordForgotBody }, handler: c.forgotPassword })
  .route({ method: 'post', path: '/auth/password/reset', tag, summary: 'Reset password with the OTP', middleware: [loginLimiter], schemas: { body: passwordResetBody }, handler: c.resetPassword });
