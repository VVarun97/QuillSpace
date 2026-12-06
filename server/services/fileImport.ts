import path from 'node:path';
import mammoth from 'mammoth';
import { marked } from 'marked';
import { sanitizeRichHtml } from './sanitize.js';

export const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.docx'] as const;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export class FileImportError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FileImportError';
    this.statusCode = statusCode;
  }
}

export interface ImportedDocumentContent {
  title: string;
  contentHtml: string;
  sourceFilename: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function deriveTitleFromFilename(filename: string): string {
  const baseName = path.basename(filename, path.extname(filename));
  const normalized = baseName.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized.slice(0, 120) || 'Imported Document';
}

function convertPlainTextToHtml(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return '<p></p>';
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`);

  return paragraphs.join('');
}

/**
 * Parses an uploaded .txt, .md, or .docx file buffer into sanitized rich-text HTML.
 */
export async function parseUploadedFile(
  filename: string,
  buffer: Buffer,
  explicitTitle?: string,
): Promise<ImportedDocumentContent> {
  if (!filename) {
    throw new FileImportError('A file name is required.');
  }

  const ext = path.extname(filename).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number])) {
    throw new FileImportError(
      `Unsupported file type "${ext || 'unknown'}". Supported formats: ${SUPPORTED_EXTENSIONS.join(', ')}.`,
    );
  }

  if (!buffer || buffer.byteLength === 0) {
    throw new FileImportError('The uploaded file is empty.');
  }

  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new FileImportError('File exceeds the 2 MB maximum size limit.', 413);
  }

  let rawHtml = '';

  if (ext === '.txt') {
    rawHtml = convertPlainTextToHtml(buffer.toString('utf8'));
  } else if (ext === '.md') {
    const markdown = buffer.toString('utf8');
    rawHtml = marked.parse(markdown, { async: false, gfm: true, breaks: true }) as string;
  } else if (ext === '.docx') {
    try {
      const result = await mammoth.convertToHtml({ buffer });
      rawHtml = result.value;
    } catch {
      throw new FileImportError(
        'Could not parse the .docx file. Ensure it is a valid Word (.docx) document.',
      );
    }
  }

  const title = (explicitTitle?.trim() || deriveTitleFromFilename(filename)).slice(0, 120);

  return {
    title,
    contentHtml: sanitizeRichHtml(rawHtml),
    sourceFilename: path.basename(filename),
  };
}
