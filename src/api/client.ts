import type {
  DocumentItem,
  DocumentShare,
  SharePermission,
  User,
} from '../types/index.ts';

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { userId?: string } = {},
): Promise<T> {
  const { userId, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (userId) {
    mergedHeaders.set('x-user-id', userId);
  }
  if (!(rest.body instanceof FormData) && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...rest,
    headers: mergedHeaders,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new ApiError(
      payload.error ?? `Request failed (${res.status})`,
      res.status,
    );
  }

  return payload;
}

export const api = {
  async listUsers(): Promise<User[]> {
    const data = await request<{ users: User[] }>('/api/users');
    return data.users;
  },

  async login(userIdOrEmail: { userId?: string; email?: string }): Promise<User> {
    const data = await request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(userIdOrEmail),
    });
    return data.user;
  },

  async listDocuments(userId: string): Promise<DocumentItem[]> {
    const data = await request<{ documents: DocumentItem[] }>('/api/documents', {
      userId,
    });
    return data.documents;
  },

  async getDocument(userId: string, docId: string): Promise<DocumentItem> {
    const data = await request<{ document: DocumentItem }>(
      `/api/documents/${encodeURIComponent(docId)}`,
      { userId },
    );
    return data.document;
  },

  async createDocument(
    userId: string,
    body: { title?: string; contentHtml?: string },
  ): Promise<DocumentItem> {
    const data = await request<{ document: DocumentItem }>('/api/documents', {
      method: 'POST',
      userId,
      body: JSON.stringify(body),
    });
    return data.document;
  },

  async updateDocument(
    userId: string,
    docId: string,
    body: { title?: string; contentHtml?: string },
  ): Promise<DocumentItem> {
    const data = await request<{ document: DocumentItem }>(
      `/api/documents/${encodeURIComponent(docId)}`,
      {
        method: 'PATCH',
        userId,
        body: JSON.stringify(body),
      },
    );
    return data.document;
  },

  async deleteDocument(userId: string, docId: string): Promise<void> {
    await request<{ deletedId: string }>(
      `/api/documents/${encodeURIComponent(docId)}`,
      {
        method: 'DELETE',
        userId,
      },
    );
  },

  async uploadNewDocument(
    userId: string,
    file: File,
    title?: string,
  ): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append('file', file);
    if (title?.trim()) {
      formData.append('title', title.trim());
    }
    const data = await request<{ document: DocumentItem }>(
      '/api/documents/import',
      {
        method: 'POST',
        userId,
        body: formData,
      },
    );
    return data.document;
  },

  async importIntoDocument(
    userId: string,
    docId: string,
    file: File,
    mode: 'append' | 'replace',
  ): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', mode);
    const data = await request<{ document: DocumentItem }>(
      `/api/documents/${encodeURIComponent(docId)}/import`,
      {
        method: 'POST',
        userId,
        body: formData,
      },
    );
    return data.document;
  },

  async listShares(userId: string, docId: string): Promise<DocumentShare[]> {
    const data = await request<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`,
      { userId },
    );
    return data.shares;
  },

  async upsertShare(
    userId: string,
    docId: string,
    payload: { userId?: string; email?: string; permission: SharePermission },
  ): Promise<DocumentShare[]> {
    const data = await request<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`,
      {
        method: 'PUT',
        userId,
        body: JSON.stringify(payload),
      },
    );
    return data.shares;
  },

  async revokeShare(
    userId: string,
    docId: string,
    targetUserId: string,
  ): Promise<DocumentShare[]> {
    const data = await request<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares/${encodeURIComponent(targetUserId)}`,
      {
        method: 'DELETE',
        userId,
      },
    );
    return data.shares;
  },
};
