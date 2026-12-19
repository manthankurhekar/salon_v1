import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { Errors } from '../lib/errors';
import { Salon } from '../modules/salons/salon.model';
import { Staff } from '../modules/staff/staff.model';
import { User } from '../modules/users/user.model';

export interface SalonAccess {
  salonId: string;
  role: 'owner' | 'staff' | 'admin';
  /** set for staff (their own stylist record) and for an owner who is also a stylist */
  staffId: string | null;
  timezone: string;
}

/**
 * Checks IN THE DATABASE that the logged-in user may act on :salonId (not just the token's hint), so a
 * brand-new owner is never blocked by an older token. Use after `authenticate`.
 * Staff results must always be limited to `req.salonAccess.staffId` by the service.
 */
export function requireSalonAccess(...allowed: Array<'owner' | 'staff'>) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const auth = req.auth;
    if (!auth) throw Errors.unauthenticated();
    const salonId = String(req.params.salonId ?? '');
    if (!Types.ObjectId.isValid(salonId)) throw Errors.notFound('Salon');
    const salon = await Salon.findById(salonId).select('ownerId timezone').lean();
    if (!salon) throw Errors.notFound('Salon');

    if (auth.role === 'admin') {
      req.salonAccess = { salonId, role: 'admin', staffId: null, timezone: salon.timezone };
      return next();
    }
    if (auth.role === 'owner' && allowed.includes('owner') && String(salon.ownerId) === auth.userId) {
      const own = await Staff.findOne({ salonId, userId: auth.userId, active: true }).select('_id').lean();
      req.salonAccess = { salonId, role: 'owner', staffId: own ? String(own._id) : null, timezone: salon.timezone };
      return next();
    }
    if (auth.role === 'staff' && allowed.includes('staff')) {
      const user = await User.findById(auth.userId).select('salonId staffId status mustChangePassword').lean();
      if (user?.mustChangePassword) throw Errors.forbidden('Please change your temporary password first');
      if (user && user.status === 'active' && String(user.salonId) === salonId && user.staffId) {
        const staff = await Staff.findOne({ _id: user.staffId, salonId, active: true }).select('_id').lean();
        if (staff) {
          req.salonAccess = { salonId, role: 'staff', staffId: String(staff._id), timezone: salon.timezone };
          return next();
        }
      }
    }
    throw Errors.forbidden();
  };
}
