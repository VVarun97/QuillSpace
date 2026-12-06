import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { DocumentShareRecord, UserRecord } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { getDocumentWithAccess } from './documents.js';

const upsertShareSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  email: z.string().trim().email().optional(),
  permission: z.enum(['view', 'edit']),
}).refine((v) => Boolean(v.userId || v.email), {
  message: 'Provide a userId or email to share with.',
});

function listSharesForDocument(
  db: DatabaseSync,
  documentId: string,
): DocumentShareRecord[] {
  return db
    .prepare(
      `SELECT
         ds.id,
         ds.document_id,
         ds.user_id,
         ds.permission,
         ds.granted_by,
         ds.created_at,
         u.name AS user_name,
         u.email AS user_email,
         u.avatar_color AS user_avatar_color,
         u.role_title AS user_role_title
       FROM document_shares ds
       JOIN users u ON u.id = ds.user_id
       WHERE ds.document_id = ?
       ORDER BY u.name ASC`,
    )
    .all(documentId) as unknown as DocumentShareRecord[];
}

export function createSharesRouter(db: DatabaseSync): Router {
  const router = Router();
  router.use(requireAuth(db));

  // List shares on a document (any authorized collaborator or owner)
  router.get('/:id/shares', (req, res) => {
    const docId = String(req.params.id);
    const { exists, doc } = getDocumentWithAccess(
      db,
      docId,
      req.currentUser!.id,
    );

    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!doc) {
      res.status(403).json({
        error: 'You do not have permission to view sharing settings for this document.',
      });
      return;
    }

    res.json({ shares: listSharesForDocument(db, docId) });
  });

  // Grant or update share permission (owner only)
  router.put('/:id/shares', (req, res) => {
    const parsed = upsertShareSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid share payload.',
      });
      return;
    }

    const docId = String(req.params.id);
    const callerId = req.currentUser!.id;
    const { exists, doc } = getDocumentWithAccess(db, docId, callerId);

    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!doc || doc.access_role !== 'owner') {
      res.status(403).json({
        error: 'Only the document owner can manage sharing permissions.',
      });
      return;
    }

    const targetUser = parsed.data.userId
      ? (db
          .prepare('SELECT id, name, email, avatar_color, role_title FROM users WHERE id = ?')
          .get(parsed.data.userId) as UserRecord | undefined)
      : (db
          .prepare('SELECT id, name, email, avatar_color, role_title FROM users WHERE email = ?')
          .get(parsed.data.email!) as UserRecord | undefined);

    if (!targetUser) {
      res.status(404).json({ error: 'Target user account not found.' });
      return;
    }

    if (targetUser.id === doc.owner_id) {
      res.status(400).json({
        error: 'The document owner already has full access.',
      });
      return;
    }

    const now = new Date().toISOString();
    const existingShare = db
      .prepare('SELECT id FROM document_shares WHERE document_id = ? AND user_id = ?')
      .get(docId, targetUser.id) as { id: string } | undefined;

    if (existingShare) {
      db.prepare('UPDATE document_shares SET permission = ? WHERE id = ?').run(
        parsed.data.permission,
        existingShare.id,
      );
    } else {
      db.prepare(
        `INSERT INTO document_shares (id, document_id, user_id, permission, granted_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        `share-${crypto.randomUUID()}`,
        docId,
        targetUser.id,
        parsed.data.permission,
        callerId,
        now,
      );
    }

    res.json({ shares: listSharesForDocument(db, docId) });
  });

  // Revoke a user's share (owner only)
  router.delete('/:id/shares/:targetUserId', (req, res) => {
    const docId = String(req.params.id);
    const targetUserId = String(req.params.targetUserId);
    const callerId = req.currentUser!.id;
    const { exists, doc } = getDocumentWithAccess(db, docId, callerId);

    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!doc || doc.access_role !== 'owner') {
      res.status(403).json({
        error: 'Only the document owner can revoke access.',
      });
      return;
    }

    const result = db
      .prepare('DELETE FROM document_shares WHERE document_id = ? AND user_id = ?')
      .run(docId, targetUserId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Share entry not found for that user.' });
      return;
    }

    res.json({ shares: listSharesForDocument(db, docId) });
  });

  return router;
}
