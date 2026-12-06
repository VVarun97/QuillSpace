import { useRef, useState } from 'react';
import { FileUp, UploadCloud, X } from 'lucide-react';
import { api } from '../api/client.ts';
import type { DocumentItem } from '../types/index.ts';

const ALLOWED_EXTS = ['.txt', '.md', '.docx'];
const MAX_BYTES = 2 * 1024 * 1024;

interface UploadModalProps {
  userId: string;
  currentEditableDoc: DocumentItem | null;
  defaultTarget: 'new' | 'current';
  onClose: () => void;
  onSuccess: (doc: DocumentItem, actionLabel: string) => void;
}

export function UploadModal({
  userId,
  currentEditableDoc,
  defaultTarget,
  onClose,
  onSuccess,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [target, setTarget] = useState<'new' | 'current'>(
    currentEditableDoc ? defaultTarget : 'new',
  );
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function validateClientFile(file: File): string | null {
    const lower = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
    if (!hasValidExt) {
      return `Unsupported file "${file.name}". Supported formats: ${ALLOWED_EXTS.join(', ')}.`;
    }
    if (file.size === 0) {
      return 'The selected file is empty.';
    }
    if (file.size > MAX_BYTES) {
      return 'File exceeds the 2 MB maximum size limit.';
    }
    return null;
  }

  function handleFileChosen(file: File | undefined) {
    if (!file) return;
    const validationError = validateClientFile(file);
    if (validationError) {
      setError(validationError);
      setSelectedFile(null);
      return;
    }
    setError(null);
    setSelectedFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a .txt, .md, or .docx file to upload.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (target === 'current' && currentEditableDoc) {
        const updated = await api.importIntoDocument(
          userId,
          currentEditableDoc.id,
          selectedFile,
          importMode,
        );
        onSuccess(
          updated,
          `Imported ${selectedFile.name} into "${updated.title}"`,
        );
      } else {
        const created = await api.uploadNewDocument(
          userId,
          selectedFile,
          customTitle,
        );
        onSuccess(created, `Created "${created.title}" from ${selectedFile.name}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="upload-modal-title">
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h3 id="upload-modal-title">Upload &amp; Import File</h3>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close upload dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-alert">{error}</div>}

          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFileChosen(e.dataTransfer.files?.[0]);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".txt,.md,.docx"
              style={{ display: 'none' }}
              onChange={(e) => handleFileChosen(e.target.files?.[0])}
            />
            <UploadCloud size={28} style={{ color: 'var(--accent)', marginBottom: 8 }} />
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {selectedFile
                ? selectedFile.name
                : 'Click to select or drag a file here'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              {selectedFile
                ? `${(selectedFile.size / 1024).toFixed(1)} KB — ready to import`
                : 'Supported types: .txt, .md, .docx (max 2 MB)'}
            </div>
          </div>

          {currentEditableDoc && (
            <div>
              <span className="field-label">Import Destination</span>
              <select
                className="select-input"
                value={target}
                onChange={(e) => setTarget(e.target.value as 'new' | 'current')}
              >
                <option value="new">Create a new editable document</option>
                <option value="current">
                  Import into current draft (&ldquo;{currentEditableDoc.title}&rdquo;)
                </option>
              </select>
            </div>
          )}

          {target === 'new' ? (
            <div>
              <label className="field-label" htmlFor="upload-doc-title">
                Document Title (optional — defaults to filename)
              </label>
              <input
                id="upload-doc-title"
                type="text"
                className="text-input"
                placeholder="Leave blank to derive from filename"
                value={customTitle}
                maxLength={120}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
            </div>
          ) : (
            <div>
              <label className="field-label" htmlFor="import-mode">
                How should the imported content be applied?
              </label>
              <select
                id="import-mode"
                className="select-input"
                value={importMode}
                onChange={(e) =>
                  setImportMode(e.target.value as 'append' | 'replace')
                }
              >
                <option value="append">Append to end of current draft</option>
                <option value="replace">Replace current draft content</option>
              </select>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !selectedFile}
          >
            <FileUp size={15} />
            <span>{submitting ? 'Importing...' : 'Import Document'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
