import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { UserRecord } from '../db.js';

declare global {
  namespace Express {
    interface Request {
      currentUser?: UserRecord;
    }
  }
}

export function requireAuth(db: DatabaseSync) {
  const findUser = db.prepare(
    'SELECT id, name, email, avatar_color, role_title FROM users WHERE id = ?',
  );

  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.header('x-user-id')?.trim();
    if (!userId) {
      res.status(401).json({
        error: 'Authentication required. Select or provide a valid x-user-id header.',
      });
      return;
    }

    const user = findUser.get(userId) as UserRecord | undefined;
    if (!user) {
      res.status(401).json({ error: `Unknown user "${userId}".` });
      return;
    }

    req.currentUser = user;
    next();
  };
}
