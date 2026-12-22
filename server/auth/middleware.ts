/**
 * Express authentication and role-based access control (RBAC) middleware.
 *
 * Every protected route verifies the Bearer token on the server.
 * The backend never trusts a student_id, faculty_id, or role passed by the client
 * without checking it against req.user from the authenticated session.
 */

import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedUser } from '../types.ts';
import { getSession } from './security.ts';

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  authToken?: string;
}

/**
 * Extracts the Bearer token from the Authorization header.
 */
export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Requires any valid authenticated session (student or faculty).
 */
export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = getSession(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}

/**
 * Requires any faculty user (either Admin Faculty or Non-admin Faculty).
 */
export function requireFaculty(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.accountType !== 'faculty') {
    res.status(403).json({ error: 'Access denied. Faculty account required.' });
    return;
  }
  next();
}

/**
 * Requires Admin Faculty privileges for any write or management operation.
 */
export function requireAdminFaculty(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.accountType !== 'faculty' || req.user.facultyRole !== 'admin') {
    res.status(403).json({ error: 'Access denied. Admin Faculty permission required.' });
    return;
  }
  next();
}

/**
 * Resolves the authorized student_id for reading academic records.
 * - Students ALWAYS get their own authenticated userId (ignores query/param overrides).
 * - Faculty (Admin or Non-admin) may pass a target student_id to inspect.
 */
export function resolveAuthorizedStudentId(
  user: AuthenticatedUser,
  requestedStudentId?: string
): { studentId: string | null; error?: string } {
  if (user.accountType === 'student') {
    if (requestedStudentId && requestedStudentId.trim() && requestedStudentId.trim() !== user.userId) {
      return {
        studentId: null,
        error: 'Access denied. Students can only view their own academic records.',
      };
    }
    return { studentId: user.userId };
  }

  // Faculty may retrieve records for a specific student ID.
  if (!requestedStudentId || !requestedStudentId.trim()) {
    return { studentId: null, error: 'Please specify a student ID to retrieve.' };
  }
  return { studentId: requestedStudentId.trim() };
}
