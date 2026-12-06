import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Lock,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client.ts';
import type { DocumentItem } from '../types/index.ts';
import { Toolbar } from './Toolbar.tsx';

interface EditorViewProps {
  doc: DocumentItem;
  userId: string;
  externalSyncKey: number;
  onDocumentUpdated: (doc: DocumentItem) => void;
  onOpenShare: () => void;
  onOpenImportIntoCurrent: () => void;
  onDeleteDoc: (doc: DocumentItem) => void;
}

type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

export function EditorView({
  doc,
  userId,
  externalSyncKey,
  onDocumentUpdated,
  onOpenShare,
  onOpenImportIntoCurrent,
  onDeleteDoc,
}: EditorViewProps) {
  const canEdit = doc.access_role === 'owner' || doc.access_role === 'edit';
  const isOwner = doc.access_role === 'owner';

  const [title, setTitle] = useState(doc.title);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [wordCount, setWordCount] = useState(0);

  const loadedDocIdRef = useRef<string>(doc.id);
  const lastSavedRef = useRef<{ title: string; html: string }>({
    title: doc.title,
    html: doc.content_html,
  });
  const debounceTimerRef = useRef<number | null>(null);
  const titleRef = useRef(title);
  titleRef.current = title;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Placeholder.configure({
        placeholder: 'Start writing your document...',
      }),
    ],
    content: doc.content_html,
    editable: canEdit,
    onUpdate: ({ editor: ed }) => {
      const text = ed.getText().trim();
      setWordCount(text ? text.split(/\s+/).length : 0);

      if (!canEdit) return;

      const currentHtml = ed.getHTML();
      if (
        currentHtml !== lastSavedRef.current.html ||
        titleRef.current.trim() !== lastSavedRef.current.title
      ) {
        setSaveState('unsaved');
        scheduleAutoSave(titleRef.current, currentHtml);
      }
    },
  });

  const persistChanges = useCallback(
    async (nextTitle: string, nextHtml: string) => {
      if (!canEdit) return;
      const trimmedTitle = nextTitle.trim();
      if (!trimmedTitle) {
        setErrorMessage('Document title cannot be empty.');
        setSaveState('error');
        return;
      }

      if (
        trimmedTitle === lastSavedRef.current.title &&
        nextHtml === lastSavedRef.current.html
      ) {
        setSaveState('saved');
        return;
      }

      setSaveState('saving');
      setErrorMessage(null);
      try {
        const updated = await api.updateDocument(userId, doc.id, {
          title: trimmedTitle,
          contentHtml: nextHtml,
        });
        lastSavedRef.current = {
          title: updated.title,
          html: updated.content_html,
        };
        setSaveState('saved');
        onDocumentUpdated(updated);
      } catch (err) {
        setSaveState('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'Could not save document.',
        );
      }
    },
    [canEdit, doc.id, onDocumentUpdated, userId],
  );

  const scheduleAutoSave = useCallback(
    (nextTitle: string, nextHtml: string) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        void persistChanges(nextTitle, nextHtml);
      }, 700);
    },
    [persistChanges],
  );

  // Sync editor content when switching documents or importing a file into the draft
  useEffect(() => {
    if (!editor) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    loadedDocIdRef.current = doc.id;
    setTitle(doc.title);
    setErrorMessage(null);
    setSaveState('saved');
    lastSavedRef.current = {
      title: doc.title,
      html: doc.content_html,
    };

    editor.setEditable(canEdit);
    if (editor.getHTML() !== doc.content_html) {
      editor.commands.setContent(doc.content_html, false);
    }

    const text = editor.getText().trim();
    setWordCount(text ? text.split(/\s+/).length : 0);
  }, [doc.id, externalSyncKey, canEdit, editor]);

  // Keep editability updated if permission changed
  useEffect(() => {
    if (editor) {
      editor.setEditable(canEdit);
    }
  }, [canEdit, editor]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Ctrl+S / Cmd+S shortcut for explicit save
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editor && canEdit) {
          if (debounceTimerRef.current !== null) {
            window.clearTimeout(debounceTimerRef.current);
          }
          void persistChanges(titleRef.current, editor.getHTML());
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, editor, persistChanges]);

  function handleTitleChange(nextValue: string) {
    setTitle(nextValue);
    if (!canEdit || !editor) return;
    setSaveState('unsaved');
    scheduleAutoSave(nextValue, editor.getHTML());
  }

  function handleManualSave() {
    if (!editor || !canEdit) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    void persistChanges(title, editor.getHTML());
  }

  return (
    <div className="main-pane">
      <header className="editor-topbar">
        <div className="title-area">
          <input
            type="text"
            aria-label="Document title"
            className="title-input"
            value={title}
            disabled={!canEdit}
            maxLength={120}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={() => {
              if (canEdit && editor && title.trim()) {
                void persistChanges(title, editor.getHTML());
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canEdit && editor) {
                e.currentTarget.blur();
                void persistChanges(title, editor.getHTML());
              }
            }}
          />

          {isOwner ? (
            <span className="badge badge-owner">Owner</span>
          ) : (
            <span
              className={`badge ${
                doc.access_role === 'edit' ? 'badge-edit' : 'badge-view'
              }`}
            >
              Shared by {doc.owner_name} &middot;{' '}
              {doc.access_role === 'edit' ? 'Can edit' : 'View only'}
            </span>
          )}

          {doc.source_filename && (
            <span className="badge badge-neutral" title={`Source file: ${doc.source_filename}`}>
              From {doc.source_filename}
            </span>
          )}
        </div>

        <div className="topbar-controls">
          {canEdit && (
            <>
              <span className={`save-status ${saveState}`}>
                {saveState === 'saved' && (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Saved</span>
                  </>
                )}
                {saveState === 'saving' && <span>Saving...</span>}
                {saveState === 'unsaved' && <span>Unsaved changes</span>}
                {saveState === 'error' && (
                  <>
                    <AlertCircle size={14} />
                    <span>Save failed</span>
                  </>
                )}
              </span>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleManualSave}
                disabled={saveState === 'saving'}
                title="Save now (Ctrl+S)"
              >
                <Save size={14} />
                <span>Save</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenImportIntoCurrent}
                title="Import .txt, .md, or .docx content into this draft"
              >
                <FileUp size={14} />
                <span>Import</span>
              </button>
            </>
          )}

          <button type="button" className="btn btn-primary" onClick={onOpenShare}>
            <Share2 size={14} />
            <span>Share</span>
          </button>

          {isOwner && (
            <button
              type="button"
              className="btn btn-danger-ghost"
              onClick={() => onDeleteDoc(doc)}
              title="Delete document"
              aria-label="Delete document"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </header>

      {errorMessage && (
        <div className="readonly-banner" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: '#fecaca' }}>
          <AlertCircle size={15} />
          <span>{errorMessage}</span>
        </div>
      )}

      {!canEdit && (
        <div className="readonly-banner">
          <Lock size={14} />
          <span>
            You have <strong>View only</strong> access to this shared document. Ask{' '}
            <strong>{doc.owner_name}</strong> for edit permission to make changes.
          </span>
        </div>
      )}

      <Toolbar editor={editor} disabled={!canEdit} />

      <div className="editor-scroll">
        <div className="paper-sheet">
          <EditorContent editor={editor} />
        </div>
        <div className="editor-footer">
          <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
          <span>Last updated {new Date(doc.updated_at).toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
}
