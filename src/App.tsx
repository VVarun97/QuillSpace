import { useCallback, useEffect, useState } from 'react';
import { FileText, ShieldAlert } from 'lucide-react';
import { api, ApiError } from './api/client.ts';
import { EditorView } from './components/EditorView.tsx';
import { EmptyState } from './components/EmptyState.tsx';
import { ShareModal } from './components/ShareModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import type { DocumentItem, User } from './types/index.ts';

const STORAGE_USER_KEY = 'quillspace_user_id';

function getDocIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('doc');
}

function setDocIdInUrl(docId: string | null): void {
  const url = new URL(window.location.href);
  if (docId) {
    url.searchParams.set('doc', docId);
  } else {
    url.searchParams.delete('doc');
  }
  window.history.replaceState({}, '', url.toString());
}

export function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(() =>
    getDocIdFromUrl(),
  );
  const [accessError, setAccessError] = useState<string | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [showShareModal, setShowShareModal] = useState(false);
  const [uploadTarget, setUploadTarget] = useState<'new' | 'current' | null>(null);
  const [externalSyncKey, setExternalSyncKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2800);
  }, []);

  // Load seeded accounts on startup
  useEffect(() => {
    let active = true;
    api
      .listUsers()
      .then((userList) => {
        if (!active) return;
        setUsers(userList);

        const savedId = localStorage.getItem(STORAGE_USER_KEY);
        const initialUser =
          userList.find((u) => u.id === savedId) ?? userList[0] ?? null;

        if (initialUser) {
          localStorage.setItem(STORAGE_USER_KEY, initialUser.id);
          setCurrentUser(initialUser);
        }
      })
      .catch((err) => {
        if (!active) return;
        setGlobalError(
          err instanceof Error ? err.message : 'Failed to connect to server.',
        );
      })
      .finally(() => {
        if (active) setLoadingWorkspace(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshDocuments = useCallback(
    async (userId: string, preferredDocId?: string | null) => {
      try {
        const docs = await api.listDocuments(userId);
        setDocuments(docs);

        const targetId =
          preferredDocId !== undefined ? preferredDocId : selectedDocId;

        if (targetId) {
          const found = docs.find((d) => d.id === targetId);
          if (found) {
            setSelectedDocId(found.id);
            setAccessError(null);
            setDocIdInUrl(found.id);
            return;
          }

          // Check explicitly via GET /api/documents/:id to give accurate 403/404 feedback
          try {
            const directDoc = await api.getDocument(userId, targetId);
            setSelectedDocId(directDoc.id);
            setAccessError(null);
          } catch (err) {
            if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
              setAccessError(err.message);
              setSelectedDocId(null);
              return;
            }
            throw err;
          }
        } else if (docs.length > 0) {
          setSelectedDocId(docs[0].id);
          setAccessError(null);
          setDocIdInUrl(docs[0].id);
        } else {
          setSelectedDocId(null);
          setAccessError(null);
          setDocIdInUrl(null);
        }
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : 'Failed to load documents.',
        );
      }
    },
    [selectedDocId],
  );

  useEffect(() => {
    if (!currentUser || signedOut) return;
    void refreshDocuments(currentUser.id, getDocIdFromUrl() ?? selectedDocId);
  }, [currentUser?.id, signedOut]);

  const activeDoc =
    documents.find((d) => d.id === selectedDocId) ?? null;

  async function handleSelectDoc(docId: string) {
    setAccessError(null);
    setSelectedDocId(docId);
    setDocIdInUrl(docId);
    setExternalSyncKey((k) => k + 1);
  }

  async function handleCreateDoc() {
    if (!currentUser) return;
    try {
      const created = await api.createDocument(currentUser.id, {
        title: 'Untitled Document',
        contentHtml: '<p></p>',
      });
      setDocuments((prev) => [created, ...prev]);
      setSelectedDocId(created.id);
      setAccessError(null);
      setDocIdInUrl(created.id);
      setExternalSyncKey((k) => k + 1);
      showToast('Created new document');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create document.');
    }
  }

  function handleDocumentUpdated(updated: DocumentItem) {
    setDocuments((prev) => {
      const others = prev.filter((d) => d.id !== updated.id);
      return [updated, ...others];
    });
  }

  async function handleDeleteDoc(doc: DocumentItem) {
    if (!currentUser) return;
    const confirmed = window.confirm(
      `Delete "${doc.title}"? This removes the document and all shared access permanently.`,
    );
    if (!confirmed) return;

    try {
      await api.deleteDocument(currentUser.id, doc.id);
      const remaining = documents.filter((d) => d.id !== doc.id);
      setDocuments(remaining);
      const nextId = remaining[0]?.id ?? null;
      setSelectedDocId(nextId);
      setDocIdInUrl(nextId);
      setExternalSyncKey((k) => k + 1);
      showToast(`Deleted "${doc.title}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete document.');
    }
  }

  function handleSwitchUser(userId: string) {
    const nextUser = users.find((u) => u.id === userId);
    if (!nextUser) return;
    localStorage.setItem(STORAGE_USER_KEY, nextUser.id);
    setAccessError(null);
    setSignedOut(false);
    setCurrentUser(nextUser);
    setExternalSyncKey((k) => k + 1);
    showToast(`Switched to ${nextUser.name}`);
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    try {
      const user = await api.login({ email: emailInput.trim() });
      handleSwitchUser(user.id);
      setEmailInput('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  }

  if (loadingWorkspace) {
    return (
      <div className="center-state" style={{ height: '100vh' }}>
        <div className="center-card">
          <h2>Loading QuillSpace...</h2>
          <p>Preparing your documents and workspace permissions.</p>
        </div>
      </div>
    );
  }

  if (globalError && !currentUser) {
    return (
      <div className="center-state" style={{ height: '100vh' }}>
        <div className="center-card">
          <ShieldAlert size={32} style={{ color: 'var(--danger)' }} />
          <h2>Unable to load workspace</h2>
          <p>{globalError}</p>
        </div>
      </div>
    );
  }

  if (signedOut || !currentUser) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="brand-mark" style={{ marginBottom: 14 }}>
            <div className="brand-icon">
              <FileText size={16} />
            </div>
            <div>
              <div className="brand-name">QuillSpace</div>
              <div className="brand-tag">Collaborative Document Workspace</div>
            </div>
          </div>

          <h2 style={{ margin: '8px 0 6px', fontFamily: 'var(--font-serif)' }}>
            Sign in to continue
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Select a seeded account below or sign in with a teammate email to
            demonstrate document ownership and sharing.
          </p>

          <div className="user-pick-list">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                className="user-pick-btn"
                onClick={() => handleSwitchUser(u.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    className="avatar-circle"
                    style={{ backgroundColor: u.avatar_color }}
                  >
                    {u.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{u.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {u.email} &middot; {u.role_title}
                    </div>
                  </div>
                </div>
                <span className="badge badge-neutral">Sign in</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleEmailLogin} style={{ marginTop: 18 }}>
            <label className="field-label" htmlFor="login-email">
              Or sign in by email
            </label>
            {loginError && (
              <div className="error-alert" style={{ marginBottom: 8 }}>
                {loginError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="login-email"
                type="email"
                className="text-input"
                placeholder="alice@quillspace.dev"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-primary">
                Continue
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const currentEditableDoc =
    activeDoc && (activeDoc.access_role === 'owner' || activeDoc.access_role === 'edit')
      ? activeDoc
      : null;

  return (
    <div className="app-shell">
      <Sidebar
        currentUser={currentUser}
        users={users}
        documents={documents}
        selectedDocId={selectedDocId}
        onSelectDoc={handleSelectDoc}
        onCreateDoc={handleCreateDoc}
        onOpenUpload={() => setUploadTarget('new')}
        onSwitchUser={handleSwitchUser}
        onSignOut={() => setSignedOut(true)}
      />

      {accessError ? (
        <div className="center-state">
          <div className="center-card">
            <ShieldAlert size={34} style={{ color: 'var(--danger)' }} />
            <h2>Access Restricted</h2>
            <p>{accessError}</p>
            <div className="center-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setAccessError(null);
                  const fallback = documents[0]?.id ?? null;
                  setSelectedDocId(fallback);
                  setDocIdInUrl(fallback);
                }}
              >
                Back to My Workspace
              </button>
            </div>
          </div>
        </div>
      ) : activeDoc ? (
        <EditorView
          doc={activeDoc}
          userId={currentUser.id}
          externalSyncKey={externalSyncKey}
          onDocumentUpdated={handleDocumentUpdated}
          onOpenShare={() => setShowShareModal(true)}
          onOpenImportIntoCurrent={() => setUploadTarget('current')}
          onDeleteDoc={handleDeleteDoc}
        />
      ) : (
        <EmptyState
          onCreateDoc={handleCreateDoc}
          onOpenUpload={() => setUploadTarget('new')}
        />
      )}

      {showShareModal && activeDoc && (
        <ShareModal
          doc={activeDoc}
          currentUser={currentUser}
          users={users}
          onClose={() => setShowShareModal(false)}
          onSharesChanged={() => {
            void refreshDocuments(currentUser.id, activeDoc.id);
          }}
        />
      )}

      {uploadTarget !== null && (
        <UploadModal
          userId={currentUser.id}
          currentEditableDoc={currentEditableDoc}
          defaultTarget={uploadTarget}
          onClose={() => setUploadTarget(null)}
          onSuccess={(doc, message) => {
            setUploadTarget(null);
            setDocuments((prev) => {
              const others = prev.filter((d) => d.id !== doc.id);
              return [doc, ...others];
            });
            setSelectedDocId(doc.id);
            setAccessError(null);
            setDocIdInUrl(doc.id);
            setExternalSyncKey((k) => k + 1);
            showToast(message);
          }}
        />
      )}

      {toast && (
        <div className="toast-banner" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
