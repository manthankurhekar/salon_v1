import { z } from 'zod';
import { AUTH_REALMS, OTP_PURPOSES } from '../enums';
import { indianPhone } from './common';

export const consentInput = z.strictObject({ whatsapp: z.boolean(), sms: z.boolean() });

export const otpRequestBody = z.strictObject({
  phone: indianPhone,
  purpose: z.enum(OTP_PURPOSES).default('login'),
});

export const otpVerifyBody = z.strictObject({
  phone: indianPhone,
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  name: z.string().trim().min(1).max(80).optional(),
  consent: consentInput.optional(),
});

export const password = z.string().min(8, 'At least 8 characters').max(128);

export const ownerRegisterBody = z.strictObject({
  name: z.string().trim().min(1).max(80),
  phone: indianPhone,
  email: z.email().toLowerCase(),
  password,
  otpCode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const loginBody = z.strictObject({
  /** email or phone */
  identifier: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});

export const refreshBody = z.strictObject({ realm: z.enum(AUTH_REALMS) });

export const passwordChangeBody = z.strictObject({ currentPassword: z.string().min(1), newPassword: password });

export const passwordForgotBody = z.strictObject({ phone: indianPhone });

export const passwordResetBody = z.strictObject({
  phone: indianPhone,
  code: z.string().regex(/^\d{6}$/),
  newPassword: password,
});

export const updateMeBody = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.email().toLowerCase().optional(),
  consent: consentInput.optional(),
});

export type OtpRequestBody = z.input<typeof otpRequestBody>;
export type OtpVerifyBody = z.input<typeof otpVerifyBody>;
export type OwnerRegisterBody = z.input<typeof ownerRegisterBody>;
export type LoginBody = z.input<typeof loginBody>;
export type PasswordChangeBody = z.input<typeof passwordChangeBody>;
export type PasswordResetBody = z.input<typeof passwordResetBody>;
export type UpdateMeBody = z.input<typeof updateMeBody>;
