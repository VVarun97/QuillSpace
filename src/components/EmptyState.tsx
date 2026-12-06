import { FilePlus2, FileText, Upload } from 'lucide-react';

interface EmptyStateProps {
  onCreateDoc: () => void;
  onOpenUpload: () => void;
}

export function EmptyState({ onCreateDoc, onOpenUpload }: EmptyStateProps) {
  return (
    <div className="center-state">
      <div className="center-card">
        <FileText size={34} style={{ color: 'var(--accent)' }} />
        <h2>Select or start a document</h2>
        <p>
          Choose an owned or shared document from the sidebar, start a fresh rich-text
          draft, or import an existing <code>.txt</code>, <code>.md</code>, or{' '}
          <code>.docx</code> file.
        </p>
        <div className="center-actions">
          <button type="button" className="btn btn-primary" onClick={onCreateDoc}>
            <FilePlus2 size={15} />
            <span>New Document</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onOpenUpload}>
            <Upload size={15} />
            <span>Upload File</span>
          </button>
        </div>
      </div>
    </div>
  );
}
