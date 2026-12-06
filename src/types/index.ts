export type AccessRole = 'owner' | 'edit' | 'view';
export type SharePermission = 'view' | 'edit';

export interface User {
  id: string;
  name: string;
  email: string;
  avatar_color: string;
  role_title: string;
}

export interface DocumentItem {
  id: string;
  owner_id: string;
  title: string;
  content_html: string;
  source_filename: string | null;
  created_at: string;
  updated_at: string;
  owner_name: string;
  owner_email: string;
  owner_avatar_color: string;
  access_role: AccessRole;
  share_count: number;
}

export interface DocumentShare {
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
