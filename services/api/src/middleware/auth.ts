import type { NextFunction, Request, Response } from 'express';
import type { AuthTokenPayload, StaffPermission } from '@dht/types';
import { verifyAuthToken } from '../services/authService';
import { hasStaffPermission, isHospitalStaffRole } from '../services/permissions';
import { getStore } from '../store/sqliteStore';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthTokenPayload;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
    return;
  }

  req.auth = payload;
  next();
}

export function optionalAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header) {
    next();
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Invalid authorization header' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
    return;
  }

  req.auth = payload;
  next();
}

export function requirePatientOnly(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const targetUserId = req.params.userId || req.params.patientId;
  if (!targetUserId) {
    res.status(400).json({ error: 'Target userId is required' });
    return;
  }

  if (req.auth.sub !== targetUserId) {
    res.status(403).json({ error: 'Only the patient may perform this action' });
    return;
  }

  next();
}

export function requirePatientOrLinkedDoctor(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const targetUserId = req.params.userId || req.params.patientId;
  if (!targetUserId) {
    res.status(400).json({ error: 'Target userId is required' });
    return;
  }

  if (req.auth.sub === targetUserId) {
    next();
    return;
  }

  if (isHospitalStaffRole(req.auth.role)) {
    const hospitalId = req.auth.hospitalId;
    if (!hospitalId) {
      res.status(403).json({ error: 'Staff token missing hospital context' });
      return;
    }

    const store = getStore();
    const staff = store.getStaffById(req.auth.sub);
    if (!staff || staff.active === false || staff.hospitalId !== hospitalId) {
      res.status(403).json({ error: 'Staff account is inactive or no longer valid' });
      return;
    }

    // Clinical health-data access is limited to staff who may edit clinical
    // records; care agents use the hospital routes (basic profile, alerts, chat).
    if (!hasStaffPermission(staff, 'edit_patient_clinical')) {
      res.status(403).json({ error: 'Clinical access permission required' });
      return;
    }

    const isLinked = store.isHospitalLinkedToPatient(hospitalId, targetUserId);
    const features = store.getOrInitFeatures(targetUserId);
    if (!isLinked || !features.hospitalSharing) {
      res.status(403).json({ error: 'Patient has not granted active sharing access to your hospital' });
      return;
    }

    next();
    return;
  }

  res.status(403).json({ error: 'Forbidden: insufficient permissions for patient resource' });
}

export function requireHospitalStaff(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (!isHospitalStaffRole(req.auth.role)) {
    res.status(403).json({ error: 'Hospital staff credentials required' });
    return;
  }

  if (!req.auth.hospitalId) {
    res.status(403).json({ error: 'Staff token missing hospitalId' });
    return;
  }

  const requestedHospitalId = req.params.hospitalId;
  if (requestedHospitalId && req.auth.hospitalId !== requestedHospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }

  // Store record is authoritative: a token issued before a role/active change
  // must not keep working after the account is deactivated.
  const staff = getStore().getStaffById(req.auth.sub);
  if (!staff || staff.active === false || staff.hospitalId !== req.auth.hospitalId) {
    res.status(403).json({ error: 'Staff account is inactive or no longer valid' });
    return;
  }

  next();
}

/**
 * Route-level permission gate. Resolves permissions from the stored staff
 * record (not the token snapshot) so revocations take effect immediately.
 * Must run after `requireHospitalStaff`.
 */
export function requireStaffPermission(permission: StaffPermission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!isHospitalStaffRole(req.auth.role)) {
      res.status(403).json({ error: 'Hospital staff credentials required' });
      return;
    }

    const staff = getStore().getStaffById(req.auth.sub);
    if (!staff || staff.active === false) {
      res.status(403).json({ error: 'Staff account is inactive or no longer valid' });
      return;
    }

    const requestedHospitalId = req.params.hospitalId;
    if (requestedHospitalId && staff.hospitalId !== requestedHospitalId) {
      res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
      return;
    }

    if (!hasStaffPermission(staff, permission)) {
      res.status(403).json({
        error: `Permission denied: '${permission}' is required for this action`,
        requiredPermission: permission,
      });
      return;
    }

    next();
  };
}
