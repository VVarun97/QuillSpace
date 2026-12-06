import { describe, expect, it } from 'vitest';
import {
  FileImportError,
  MAX_UPLOAD_BYTES,
  deriveTitleFromFilename,
  parseUploadedFile,
} from '../server/services/fileImport.js';

describe('fileImport service', () => {
  it('derives readable titles from filenames', () => {
    expect(deriveTitleFromFilename('Q4_launch-notes_v2.md')).toBe('Q4 launch notes v2');
    expect(deriveTitleFromFilename('notes.txt')).toBe('notes');
  });

  it('converts .txt content into sanitized HTML paragraphs', async () => {
    const buffer = Buffer.from(
      'First line\nSecond line\n\nSecond paragraph with <script>alert(1)</script>',
      'utf8',
    );
    const result = await parseUploadedFile('meeting_notes.txt', buffer);

    expect(result.title).toBe('meeting notes');
    expect(result.sourceFilename).toBe('meeting_notes.txt');
    expect(result.contentHtml).toContain('<p>First line<br />Second line</p>');
    expect(result.contentHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.contentHtml).not.toContain('<script>');
  });

  it('converts .md headings, lists, and emphasis while stripping unsafe tags', async () => {
    const markdown = [
      '# Project Brief',
      '',
      'Includes **bold**, *italic*, and <script>evil()</script> safety.',
      '',
      '- Item one',
      '- Item two',
    ].join('\n');

    const result = await parseUploadedFile('brief.md', Buffer.from(markdown, 'utf8'));

    expect(result.title).toBe('brief');
    expect(result.contentHtml).toContain('<h1>Project Brief</h1>');
    expect(result.contentHtml).toContain('<strong>bold</strong>');
    expect(result.contentHtml).toContain('<em>italic</em>');
    expect(result.contentHtml).toContain('<ul>');
    expect(result.contentHtml).not.toContain('<script>');
  });

  it('rejects unsupported extensions, empty files, oversized files, and corrupt docx', async () => {
    await expect(
      parseUploadedFile('contract.pdf', Buffer.from('%PDF-1.4', 'utf8')),
    ).rejects.toThrowError(/Supported formats: \.txt, \.md, \.docx/);

    await expect(
      parseUploadedFile('empty.txt', Buffer.alloc(0)),
    ).rejects.toThrowError(FileImportError);

    await expect(
      parseUploadedFile('huge.txt', Buffer.alloc(MAX_UPLOAD_BYTES + 1, 'a')),
    ).rejects.toThrowError(/2 MB/);

    await expect(
      parseUploadedFile('broken.docx', Buffer.from('not a real zip archive', 'utf8')),
    ).rejects.toThrowError(/valid Word \(\.docx\) document/);
  });
});
