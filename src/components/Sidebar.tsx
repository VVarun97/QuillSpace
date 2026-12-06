import { useMemo, useState } from 'react';
import {
  FilePlus2,
  FileText,
  LogOut,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import type { DocumentItem, User } from '../types/index.ts';

interface SidebarProps {
  currentUser: User;
  users: User[];
  documents: DocumentItem[];
  selectedDocId: string | null;
  onSelectDoc: (docId: string) => void;
  onCreateDoc: () => void;
  onOpenUpload: () => void;
  onSwitchUser: (userId: string) => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(isoDate).toLocaleDateString();
}

export function Sidebar({
  currentUser,
  users,
  documents,
  selectedDocId,
  onSelectDoc,
  onCreateDoc,
  onOpenUpload,
  onSwitchUser,
  onSignOut,
}: SidebarProps) {
  const [query, setQuery] = useState('');

  const { ownedDocs, sharedDocs } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? documents.filter(
          (doc) =>
            doc.title.toLowerCase().includes(q) ||
            doc.owner_name.toLowerCase().includes(q),
        )
      : documents;

    return {
      ownedDocs: filtered.filter((d) => d.access_role === 'owner'),
      sharedDocs: filtered.filter((d) => d.access_role !== 'owner'),
    };
  }, [documents, query]);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark">
          <div className="brand-icon">
            <FileText size={16} />
          </div>
          <div>
            <div className="brand-name">QuillSpace</div>
            <div className="brand-tag">Rich Docs &amp; Sharing</div>
          </div>
        </div>
      </div>

      <div className="account-card">
        <div className="account-label">
          <span>Active Account</span>
          <button
            type="button"
            className="signout-link"
            onClick={onSignOut}
            title="Sign out to account picker"
          >
            <LogOut size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
            Sign out
          </button>
        </div>
        <div className="account-select-row">
          <div
            className="avatar-circle"
            style={{ backgroundColor: currentUser.avatar_color }}
          >
            {getInitials(currentUser.name)}
          </div>
          <select
            aria-label="Switch active user"
            className="account-select"
            value={currentUser.id}
            onChange={(e) => onSwitchUser(e.target.value)}
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role_title})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="sidebar-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onCreateDoc}
        >
          <FilePlus2 size={15} />
          <span>New Doc</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onOpenUpload}
        >
          <Upload size={15} />
          <span>Upload</span>
        </button>
      </div>

      <div className="sidebar-search">
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            type="search"
            className="search-input"
            placeholder="Filter documents..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter documents"
          />
        </div>
      </div>

      <div className="sidebar-lists">
        <div className="doc-section-header">
          <span>My Documents</span>
          <span className="section-count">{ownedDocs.length}</span>
        </div>

        {ownedDocs.length === 0 ? (
          <div className="empty-list-hint">
            {query ? 'No matching owned documents.' : 'Create or upload your first doc.'}
          </div>
        ) : (
          ownedDocs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              className={`doc-item ${selectedDocId === doc.id ? 'active' : ''}`}
              onClick={() => onSelectDoc(doc.id)}
            >
              <div className="doc-item-title-row">
                <span className="doc-item-title">{doc.title}</span>
                {doc.share_count > 0 && (
                  <span className="badge badge-neutral" title={`Shared with ${doc.share_count}`}>
                    <Users size={10} />
                    {doc.share_count}
                  </span>
                )}
              </div>
              <div className="doc-item-meta">
                <span>Owned by you</span>
                <span>{formatRelativeTime(doc.updated_at)}</span>
              </div>
            </button>
          ))
        )}

        <div className="doc-section-header" style={{ marginTop: 10 }}>
          <span>Shared With Me</span>
          <span className="section-count">{sharedDocs.length}</span>
        </div>

        {sharedDocs.length === 0 ? (
          <div className="empty-list-hint">
            {query ? 'No matching shared documents.' : 'No documents shared with you yet.'}
          </div>
        ) : (
          sharedDocs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              className={`doc-item ${selectedDocId === doc.id ? 'active' : ''}`}
              onClick={() => onSelectDoc(doc.id)}
            >
              <div className="doc-item-title-row">
                <span className="doc-item-title">{doc.title}</span>
                <span
                  className={`badge ${
                    doc.access_role === 'edit' ? 'badge-edit' : 'badge-view'
                  }`}
                >
                  {doc.access_role === 'edit' ? 'Can edit' : 'View only'}
                </span>
              </div>
              <div className="doc-item-meta">
                <span className="doc-owner-chip">
                  <span
                    className="avatar-circle sm"
                    style={{ backgroundColor: doc.owner_avatar_color }}
                  >
                    {getInitials(doc.owner_name)}
                  </span>
                  <span>{doc.owner_name}</span>
                </span>
                <span>{formatRelativeTime(doc.updated_at)}</span>
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
