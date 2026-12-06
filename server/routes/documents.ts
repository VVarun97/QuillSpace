import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { DocumentRow, DocumentWithAccess } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  FileImportError,
  MAX_UPLOAD_BYTES,
  parseUploadedFile,
} from '../services/fileImport.js';
import { sanitizeRichHtml } from '../services/sanitize.js';

const createDocSchema = z.object({
  title: z.string().trim().min(1, 'Document title cannot be empty.').max(120).optional(),
  contentHtml: z.string().max(500_000).optional(),
});

const updateDocSchema = z
  .object({
    title: z.string().trim().min(1, 'Document title cannot be empty.').max(120).optional(),
    contentHtml: z.string().max(500_000).optional(),
  })
  .refine((v) => v.title !== undefined || v.contentHtml !== undefined, {
    message: 'Provide title or contentHtml to update.',
  });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

export function getDocumentWithAccess(
  db: DatabaseSync,
  documentId: string,
  userId: string,
): { exists: boolean; doc?: DocumentWithAccess } {
  const rawExists = db.prepare('SELECT id FROM documents WHERE id = ?').get(documentId) as
    | { id: string }
    | undefined;

  if (!rawExists) {
    return { exists: false };
  }

  const row = db
    .prepare(
      `SELECT
         d.id,
         d.owner_id,
         d.title,
         d.content_html,
         d.source_filename,
         d.created_at,
         d.updated_at,
         u.name AS owner_name,
         u.email AS owner_email,
         u.avatar_color AS owner_avatar_color,
         CASE
           WHEN d.owner_id = ? THEN 'owner'
           ELSE ds.permission
         END AS access_role,
         (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN document_shares ds ON ds.document_id = d.id AND ds.user_id = ?
       WHERE d.id = ? AND (d.owner_id = ? OR ds.user_id IS NOT NULL)`,
    )
    .get(userId, userId, documentId, userId) as DocumentWithAccess | undefined;

  return { exists: true, doc: row };
}

function handleSingleUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'File exceeds the 2 MB maximum upload limit.',
        });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  });
}

export function createDocumentsRouter(db: DatabaseSync): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.use(auth);

  // List all documents owned by or shared with the authenticated user
  router.get('/', (req, res) => {
    const userId = req.currentUser!.id;
    const rows = db
      .prepare(
        `SELECT
           d.id,
           d.owner_id,
           d.title,
           d.content_html,
           d.source_filename,
           d.created_at,
           d.updated_at,
           u.name AS owner_name,
           u.email AS owner_email,
           u.avatar_color AS owner_avatar_color,
           CASE
             WHEN d.owner_id = ? THEN 'owner'
             ELSE ds.permission
           END AS access_role,
           (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
         FROM documents d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN document_shares ds ON ds.document_id = d.id AND ds.user_id = ?
         WHERE d.owner_id = ? OR ds.user_id IS NOT NULL
         ORDER BY d.updated_at DESC, d.created_at DESC`,
      )
      .all(userId, userId, userId) as unknown as DocumentWithAccess[];

    res.json({ documents: rows });
  });

  // Upload a .txt, .md, or .docx file and create a new editable document
  router.post('/import', handleSingleUpload, async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({
          error: 'Please select a file (.txt, .md, or .docx) to upload.',
        });
        return;
      }

      const explicitTitle =
        typeof req.body?.title === 'string' ? req.body.title : undefined;
      const imported = await parseUploadedFile(
        file.originalname,
        file.buffer,
        explicitTitle,
      );

      const id = `doc-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const userId = req.currentUser!.id;

      db.prepare(
        `INSERT INTO documents (id, owner_id, title, content_html, source_filename, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        imported.title,
        imported.contentHtml,
        imported.sourceFilename,
        now,
        now,
      );

      const { doc } = getDocumentWithAccess(db, id, userId);
      res.status(201).json({ document: doc });
    } catch (err) {
      if (err instanceof FileImportError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to process uploaded file.' });
    }
  });

  // Get a single document
  router.get('/:id', (req, res) => {
    const { exists, doc } = getDocumentWithAccess(
      db,
      req.params.id,
      req.currentUser!.id,
    );

    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!doc) {
      res.status(403).json({
        error: 'You do not have permission to view this document.',
      });
      return;
    }

    res.json({ document: doc });
  });

  // Create a new document
  router.post('/', (req, res) => {
    const parsed = createDocSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid document payload.',
      });
      return;
    }

    const id = `doc-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const userId = req.currentUser!.id;
    const title = parsed.data.title ?? 'Untitled Document';
    const contentHtml = sanitizeRichHtml(parsed.data.contentHtml ?? '<p></p>');

    db.prepare(
      `INSERT INTO documents (id, owner_id, title, content_html, source_filename, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`,
    ).run(id, userId, title, contentHtml, now, now);

    const { doc } = getDocumentWithAccess(db, id, userId);
    res.status(201).json({ document: doc });
  });

  // Update (rename or save content) a document
  router.patch('/:id', (req, res) => {
    const parsed = updateDocSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid update payload.',
      });
      return;
    }

    const userId = req.currentUser!.id;
    const docId = String(req.params.id);
    const { exists, doc } = getDocumentWithAccess(db, docId, userId);

    if (!exists) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!doc || (doc.access_role !== 'owner' && doc.access_role !== 'edit')) {
      res.status(403).json({
        error: 'You do not have edit permission for this document.',
      });
      return;
    }

    const nextTitle = parsed.data.title ?? doc.title;
    const nextContent =
      parsed.data.contentHtml !== undefined
        ? sanitizeRichHtml(parsed.data.contentHtml)
        : doc.content_html;
    const now = new Date().toISOString();

    db.prepare(
      'UPDATE documents SET title = ?, content_html = ?, updated_at = ? WHERE id = ?',
    ).run(nextTitle, nextContent, now, docId);

    const updated = getDocumentWithAccess(db, docId, userId);
    res.json({ document: updated.doc });
  });

  // Import file content into an existing draft (append or replace)
  router.post('/:id/import', handleSingleUpload, async (req, res) => {
    try {
      const userId = req.currentUser!.id;
      const docId = String(req.params.id);
      const { exists, doc } = getDocumentWithAccess(db, docId, userId);

      if (!exists) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (!doc || (doc.access_role !== 'owner' && doc.access_role !== 'edit')) {
        res.status(403).json({
          error: 'You do not have edit permission to import into this document.',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({
          error: 'Please select a file (.txt, .md, or .docx) to import.',
        });
        return;
      }

      const imported = await parseUploadedFile(file.originalname, file.buffer);
      const mode = req.body?.mode === 'replace' ? 'replace' : 'append';

      const currentIsEmpty =
        doc.content_html.trim() === '' || doc.content_html.trim() === '<p></p>';
      const mergedHtml =
        mode === 'replace' || currentIsEmpty
          ? imported.contentHtml
          : sanitizeRichHtml(`${doc.content_html}<hr />${imported.contentHtml}`);

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE documents SET content_html = ?, source_filename = ?, updated_at = ? WHERE id = ?',
      ).run(mergedHtml, imported.sourceFilename, now, docId);

      const updated = getDocumentWithAccess(db, docId, userId);
      res.json({ document: updated.doc });
    } catch (err) {
      if (err instanceof FileImportError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Failed to import file into document.' });
    }
  });

  // Delete a document (owner only)
  router.delete('/:id', (req, res) => {
    const userId = req.currentUser!.id;
    const docId = String(req.params.id);
    const existing = db
      .prepare('SELECT id, owner_id FROM documents WHERE id = ?')
      .get(docId) as Pick<DocumentRow, 'id' | 'owner_id'> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (existing.owner_id !== userId) {
      res.status(403).json({ error: 'Only the document owner can delete this document.' });
      return;
    }

    db.prepare('DELETE FROM documents WHERE id = ?').run(docId);
    res.json({ deletedId: docId });
  });

  return router;
}
