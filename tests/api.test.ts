import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { createDatabase } from '../server/db.js';

const tempDirs: string[] = [];

function createTestContext() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quillspace-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'test.db');
  const db = createDatabase(dbPath);
  const { app } = createApp({ db });
  return { app, db, dbPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('QuillSpace API', () => {
  it('requires authentication for document endpoints', async () => {
    const { app, db } = createTestContext();
    try {
      const res = await request(app).get('/api/documents');
      expect(res.status).toBe(401);
    } finally {
      db.close();
    }
  });

  it('creates, renames, saves rich text, and persists across DB reopen', async () => {
    const { app, db, dbPath } = createTestContext();
    let createdId = '';

    try {
      const createRes = await request(app)
        .post('/api/documents')
        .set('x-user-id', 'alice')
        .send({ title: 'Initial Draft' });

      expect(createRes.status).toBe(201);
      createdId = createRes.body.document.id;
      expect(createRes.body.document.access_role).toBe('owner');

      const richHtml =
        '<h1>Architecture Plan</h1><p><strong>Bold</strong>, <em>italic</em>, and <u>underlined</u>.</p><ul><li>First</li><li>Second</li></ul>';

      const patchRes = await request(app)
        .patch(`/api/documents/${createdId}`)
        .set('x-user-id', 'alice')
        .send({
          title: 'Final Architecture Plan',
          contentHtml: richHtml,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.document.title).toBe('Final Architecture Plan');
      expect(patchRes.body.document.content_html).toContain('<u>underlined</u>');
    } finally {
      db.close();
    }

    // Reopen fresh DB instance from disk to prove persistence
    const reopenedDb = createDatabase(dbPath);
    const { app: reopenedApp } = createApp({ db: reopenedDb });
    try {
      const getRes = await request(reopenedApp)
        .get(`/api/documents/${createdId}`)
        .set('x-user-id', 'alice');

      expect(getRes.status).toBe(200);
      expect(getRes.body.document.title).toBe('Final Architecture Plan');
      expect(getRes.body.document.content_html).toContain('<h1>Architecture Plan</h1>');
      expect(getRes.body.document.content_html).toContain('<ul><li>First</li><li>Second</li></ul>');
    } finally {
      reopenedDb.close();
    }
  });

  it('validates payloads and supports uploading .md files and importing into drafts', async () => {
    const { app, db } = createTestContext();
    try {
      const invalidTitle = await request(app)
        .post('/api/documents')
        .set('x-user-id', 'alice')
        .send({ title: '   ' });
      expect(invalidTitle.status).toBe(400);

      const badUpload = await request(app)
        .post('/api/documents/import')
        .set('x-user-id', 'alice')
        .attach('file', Buffer.from('binary'), 'diagram.png');
      expect(badUpload.status).toBe(400);
      expect(badUpload.body.error).toContain('.txt, .md, .docx');

      const mdUpload = await request(app)
        .post('/api/documents/import')
        .set('x-user-id', 'alice')
        .attach('file', Buffer.from('# Imported Spec\n\n- Alpha\n- Beta', 'utf8'), 'team_spec.md');

      expect(mdUpload.status).toBe(201);
      expect(mdUpload.body.document.title).toBe('team spec');
      expect(mdUpload.body.document.source_filename).toBe('team_spec.md');
      expect(mdUpload.body.document.content_html).toContain('<h1>Imported Spec</h1>');

      const docId = mdUpload.body.document.id;
      const appendTxt = await request(app)
        .post(`/api/documents/${docId}/import`)
        .set('x-user-id', 'alice')
        .field('mode', 'append')
        .attach('file', Buffer.from('Appended addendum note', 'utf8'), 'addendum.txt');

      expect(appendTxt.status).toBe(200);
      expect(appendTxt.body.document.content_html).toContain('<h1>Imported Spec</h1>');
      expect(appendTxt.body.document.content_html).toContain('Appended addendum note');
    } finally {
      db.close();
    }
  });

  it('enforces owner, view, edit, and revoked sharing access control', async () => {
    const { app, db } = createTestContext();
    try {
      // Bob cannot read Alice's private seeded document
      const deniedRead = await request(app)
        .get('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob');
      expect(deniedRead.status).toBe(403);

      // Alice grants Bob view-only access
      const grantView = await request(app)
        .put('/api/documents/doc-alice-private/shares')
        .set('x-user-id', 'alice')
        .send({ userId: 'bob', permission: 'view' });
      expect(grantView.status).toBe(200);

      // Bob can read it and sees access_role = 'view'
      const bobRead = await request(app)
        .get('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob');
      expect(bobRead.status).toBe(200);
      expect(bobRead.body.document.access_role).toBe('view');

      // Bob cannot edit while view-only
      const bobBlockedEdit = await request(app)
        .patch('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob')
        .send({ title: 'Hijacked Title' });
      expect(bobBlockedEdit.status).toBe(403);

      // Alice upgrades Bob to edit permission
      const grantEdit = await request(app)
        .put('/api/documents/doc-alice-private/shares')
        .set('x-user-id', 'alice')
        .send({ userId: 'bob', permission: 'edit' });
      expect(grantEdit.status).toBe(200);

      // Bob can now edit content
      const bobEdit = await request(app)
        .patch('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob')
        .send({ contentHtml: '<p>Collaboratively edited by Bob.</p>' });
      expect(bobEdit.status).toBe(200);
      expect(bobEdit.body.document.content_html).toContain('Collaboratively edited by Bob.');

      // Bob still cannot delete or manage shares (owner-only)
      const bobDelete = await request(app)
        .delete('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob');
      expect(bobDelete.status).toBe(403);

      const bobShare = await request(app)
        .put('/api/documents/doc-alice-private/shares')
        .set('x-user-id', 'bob')
        .send({ userId: 'carol', permission: 'view' });
      expect(bobShare.status).toBe(403);

      // Alice revokes Bob's access
      const revoke = await request(app)
        .delete('/api/documents/doc-alice-private/shares/bob')
        .set('x-user-id', 'alice');
      expect(revoke.status).toBe(200);

      const postRevoke = await request(app)
        .get('/api/documents/doc-alice-private')
        .set('x-user-id', 'bob');
      expect(postRevoke.status).toBe(403);
    } finally {
      db.close();
    }
  });
});
