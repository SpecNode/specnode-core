export type UserRole = 'admin' | 'user' | 'viewer';

export interface User {
  id: string;
  username: string;
  displayName?: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface UserPermission {
  id: string;
  userId: string;
  permission: string;
  grantedAt: string;
}
