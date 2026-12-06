import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { UserRecord } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const loginSchema = z
  .object({
    userId: z.string().trim().min(1).optional(),
    email: z.string().trim().email().optional(),
  })
  .refine((v) => Boolean(v.userId || v.email), {
    message: 'Provide either userId or email to sign in.',
  });

export function createAuthRouter(db: DatabaseSync): Router {
  const router = Router();
  const authMiddleware = requireAuth(db);

  router.get('/users', (_req, res) => {
    const users = db
      .prepare('SELECT id, name, email, avatar_color, role_title FROM users ORDER BY name ASC')
      .all() as unknown as UserRecord[];
    res.json({ users });
  });

  router.post('/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login payload.' });
      return;
    }

    const { userId, email } = parsed.data;
    const user = userId
      ? (db
          .prepare('SELECT id, name, email, avatar_color, role_title FROM users WHERE id = ?')
          .get(userId) as UserRecord | undefined)
      : (db
          .prepare('SELECT id, name, email, avatar_color, role_title FROM users WHERE email = ?')
          .get(email!) as UserRecord | undefined);

    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    res.json({ user });
  });

  router.get('/auth/me', authMiddleware, (req, res) => {
    res.json({ user: req.currentUser });
  });

  return router;
}
