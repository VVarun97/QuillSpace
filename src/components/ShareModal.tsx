import { useEffect, useState } from 'react';
import { Check, Copy, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../api/client.ts';
import type {
  DocumentItem,
  DocumentShare,
  SharePermission,
  User,
} from '../types/index.ts';

interface ShareModalProps {
  doc: DocumentItem;
  currentUser: User;
  users: User[];
  onClose: () => void;
  onSharesChanged: () => void;
}

export function ShareModal({
  doc,
  currentUser,
  users,
  onClose,
  onSharesChanged,
}: ShareModalProps) {
  const [shares, setShares] = useState<DocumentShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [permission, setPermission] = useState<SharePermission>('edit');
  const [copied, setCopied] = useState(false);

  const isOwner = doc.access_role === 'owner';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .listShares(currentUser.id, doc.id)
      .then((rows) => {
        if (!active) return;
        setShares(rows);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load sharing details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser.id, doc.id]);

  const availableUsers = users.filter(
    (u) =>
      u.id !== doc.owner_id && !shares.some((share) => share.user_id === u.id),
  );

  useEffect(() => {
    if (availableUsers.length > 0 && !availableUsers.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(availableUsers[0].id);
    }
  }, [availableUsers, selectedUserId]);

  async function handleGrant() {
    if (!selectedUserId) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.upsertShare(currentUser.id, doc.id, {
        userId: selectedUserId,
        permission,
      });
      setShares(updated);
      onSharesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grant access.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePermissionChange(
    targetUserId: string,
    nextPermission: SharePermission,
  ) {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.upsertShare(currentUser.id, doc.id, {
        userId: targetUserId,
        permission: nextPermission,
      });
      setShares(updated);
      onSharesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update permission.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(targetUserId: string) {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.revokeShare(currentUser.id, doc.id, targetUserId);
      setShares(updated);
      onSharesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke access.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyLink() {
    const shareUrl = `${window.location.origin}/?doc=${encodeURIComponent(doc.id)}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h3 id="share-modal-title">Share &ldquo;{doc.title}&rdquo;</h3>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close share dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-alert">{error}</div>}

          <div>
            <span className="field-label">Document Owner</span>
            <div className="collab-row">
              <div className="collab-info">
                <div
                  className="avatar-circle"
                  style={{ backgroundColor: doc.owner_avatar_color }}
                >
                  {doc.owner_name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="collab-name">
                    {doc.owner_name} {doc.owner_id === currentUser.id ? '(You)' : ''}
                  </div>
                  <div className="collab-email">{doc.owner_email}</div>
                </div>
              </div>
              <span className="badge badge-owner">Owner</span>
            </div>
          </div>

          {isOwner && (
            <div>
              <span className="field-label">Grant Access to Collaborator</span>
              {availableUsers.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  All seeded team members already have access to this document.
                </p>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    aria-label="Select collaborator"
                    className="select-input"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                  >
                    {availableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Permission level"
                    className="select-input"
                    style={{ width: 130 }}
                    value={permission}
                    onChange={(e) => setPermission(e.target.value as SharePermission)}
                  >
                    <option value="edit">Can edit</option>
                    <option value="view">View only</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={saving || !selectedUserId}
                    onClick={handleGrant}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    <UserPlus size={14} />
                    <span>Share</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div>
            <span className="field-label">People with Access</span>
            {loading ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Loading collaborators...
              </div>
            ) : shares.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Private — not shared with anyone else yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {shares.map((share) => (
                  <div key={share.id} className="collab-row">
                    <div className="collab-info">
                      <div
                        className="avatar-circle"
                        style={{ backgroundColor: share.user_avatar_color }}
                      >
                        {share.user_name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="collab-name">
                          {share.user_name}{' '}
                          {share.user_id === currentUser.id ? '(You)' : ''}
                        </div>
                        <div className="collab-email">{share.user_email}</div>
                      </div>
                    </div>

                    {isOwner ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <select
                          aria-label={`Permission for ${share.user_name}`}
                          className="select-input"
                          style={{ width: 112, padding: '5px 8px' }}
                          disabled={saving}
                          value={share.permission}
                          onChange={(e) =>
                            handlePermissionChange(
                              share.user_id,
                              e.target.value as SharePermission,
                            )
                          }
                        >
                          <option value="edit">Can edit</option>
                          <option value="view">View only</option>
                        </select>
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          disabled={saving}
                          onClick={() => handleRevoke(share.user_id)}
                          title={`Revoke ${share.user_name}'s access`}
                          aria-label={`Remove ${share.user_name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`badge ${
                          share.permission === 'edit' ? 'badge-edit' : 'badge-view'
                        }`}
                      >
                        {share.permission === 'edit' ? 'Can edit' : 'View only'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn btn-secondary" onClick={handleCopyLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Link Copied' : 'Copy Document Link'}</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
