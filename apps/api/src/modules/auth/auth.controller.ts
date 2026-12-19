import type {
  loginBody,
  otpRequestBody,
  otpVerifyBody,
  ownerRegisterBody,
  passwordChangeBody,
  passwordForgotBody,
  passwordResetBody,
  refreshBody,
} from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import { User, type UserDoc } from '../users/user.model';
import * as auth from './auth.service';
import { issueSession } from './session';

export const requestOtp = ({ body }: Ctx<{ body: typeof otpRequestBody }>) => auth.requestOtp(body.phone, body.purpose);

export const verifyOtp = ({ body, res }: Ctx<{ body: typeof otpVerifyBody }>) => auth.customerOtpLogin(res, body);

export const ownerRegister = ({ body, res }: Ctx<{ body: typeof ownerRegisterBody }>) => auth.ownerRegister(res, body);

export const login = ({ body, res }: Ctx<{ body: typeof loginBody }>) => auth.passwordLogin(res, body.identifier, body.password);

export const refresh = ({ body, req, res }: Ctx<{ body: typeof refreshBody }>) =>
  auth.refreshSession(res, body.realm, req.cookies?.[auth.cookieName(body.realm)]);

export const logout = async ({ body, req, res }: Ctx<{ body: typeof refreshBody }>) => {
  await auth.logout(res, body.realm, req.cookies?.[auth.cookieName(body.realm)]);
};

/** All sessions are signed out; this device gets a fresh session (new refresh cookie + access token). */
export const changePassword = async ({ body, auth: a, res }: Ctx<{ body: typeof passwordChangeBody }>) => {
  await auth.changePassword(a!.userId, body.currentPassword, body.newPassword);
  const user = await User.findById(a!.userId).lean();
  return issueSession(res, user as UserDoc);
};

export const forgotPassword = ({ body }: Ctx<{ body: typeof passwordForgotBody }>) => auth.requestOtp(body.phone, 'password_reset');

export const resetPassword = async ({ body }: Ctx<{ body: typeof passwordResetBody }>) => {
  await auth.resetPassword(body.phone, body.code, body.newPassword);
};
