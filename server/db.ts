import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type SharePermission = 'view' | 'edit';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  avatar_color: string;
  role_title: string;
}

export interface DocumentRow {
  id: string;
  owner_id: string;
  title: string;
  content_html: string;
  source_filename: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentWithAccess extends DocumentRow {
  owner_name: string;
  owner_email: string;
  owner_avatar_color: string;
  access_role: 'owner' | 'edit' | 'view';
  share_count: number;
}

export interface DocumentShareRecord {
  id: string;
  document_id: string;
  user_id: string;
  permission: SharePermission;
  granted_by: string;
  created_at: string;
  user_name: string;
  user_email: string;
  user_avatar_color: string;
  user_role_title: string;
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ?? process.env.DATABASE_PATH ?? path.join(process.cwd(), 'data', 'quillspace.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      avatar_color TEXT NOT NULL,
      role_title TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content_html TEXT NOT NULL,
      source_filename TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_shares (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      permission TEXT NOT NULL CHECK(permission IN ('view', 'edit')),
      granted_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      UNIQUE(document_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
    CREATE INDEX IF NOT EXISTS idx_shares_document ON document_shares(document_id);
    CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);
  `);

  seedInitialData(db);
  return db;
}

function seedInitialData(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (countRow.count > 0) {
    return;
  }

  const now = new Date().toISOString();

  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, avatar_color, role_title) VALUES (?, ?, ?, ?, ?)',
  );

  insertUser.run('alice', 'Alice Chen', 'alice@quillspace.dev', '#4F46E5', 'Product Lead');
  insertUser.run('bob', 'Bob Patel', 'bob@quillspace.dev', '#0D9488', 'Staff Engineer');
  insertUser.run('carol', 'Carol Rivera', 'carol@quillspace.dev', '#D97706', 'Design Director');

  const insertDoc = db.prepare(
    `INSERT INTO documents (id, owner_id, title, content_html, source_filename, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  insertDoc.run(
    'doc-roadmap',
    'alice',
    'Q4 Product Roadmap',
    `<h1>Q4 Product Roadmap</h1>
<p>Welcome to our shared planning workspace. Below are the <strong>core priorities</strong> for this quarter, refined with <em>engineering</em> and <u>design</u> leads.</p>
<h2>1. Key Deliverables</h2>
<ul>
  <li><strong>Rich-text editor:</strong> Structured headings, inline emphasis, and clean list serialization.</li>
  <li><strong>File ingestion:</strong> Convert <code>.txt</code>, <code>.md</code>, and <code>.docx</code> briefs into live drafts.</li>
  <li><strong>Collaboration:</strong> Clear ownership boundaries with Viewer and Editor roles.</li>
</ul>
<h2>2. Rollout Sequence</h2>
<ol>
  <li>Internal dogfooding across product and engineering.</li>
  <li>Beta feedback cycle and accessibility audit.</li>
  <li>General availability release.</li>
</ol>`,
    null,
    now,
    now,
  );

  insertDoc.run(
    'doc-alice-private',
    'alice',
    'Private Hiring Calibration',
    `<h2>Confidential Notes</h2>
<p>This document is <strong>private to Alice</strong> and is intentionally not shared with other accounts so reviewers can verify access control.</p>
<ul>
  <li>Focus on product judgment and clean engineering tradeoffs.</li>
  <li>Verify end-to-end test coverage during review.</li>
</ul>`,
    null,
    now,
    now,
  );

  insertDoc.run(
    'doc-api-notes',
    'bob',
    'Storage & API Architecture',
    `<h1>Storage &amp; API Architecture</h1>
<p>We store sanitized HTML alongside normalized metadata in <strong>SQLite</strong> with foreign-key enforcement.</p>
<h2>Why SQLite?</h2>
<ul>
  <li>Zero external database setup for reviewers running locally.</li>
  <li>Transactional integrity for document updates and share grants.</li>
  <li>Easy to swap behind the repository layer if scaling to Postgres later.</li>
</ul>`,
    'architecture.md',
    now,
    now,
  );

  insertDoc.run(
    'doc-design-spec',
    'carol',
    'Editorial Typography Spec',
    `<h1>Editorial Typography Spec</h1>
<p>Our workspace pairs <strong>Newsreader</strong> for long-form document titles with <em>Inter</em> for crisp UI controls.</p>
<p><u>Important rule:</u> Maintain generous line height (1.65) and clear visual separation between owned drafts and shared documents.</p>`,
    null,
    now,
    now,
  );

  const insertShare = db.prepare(
    `INSERT INTO document_shares (id, document_id, user_id, permission, granted_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  insertShare.run('share-1', 'doc-roadmap', 'bob', 'edit', 'alice', now);
  insertShare.run('share-2', 'doc-roadmap', 'carol', 'view', 'alice', now);
  insertShare.run('share-3', 'doc-api-notes', 'alice', 'view', 'bob', now);
  insertShare.run('share-4', 'doc-design-spec', 'alice', 'edit', 'carol', now);
}
