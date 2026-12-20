/** Fila de auth.users sin el hash de la clave. */
export interface AuthUserRecord {
  id: string;
  email: string | null;
  email_confirmed_at: Date | null;
  last_sign_in_at: Date | null;
  raw_app_meta_data: Record<string, unknown>;
  raw_user_meta_data: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface AuthUserWithHash extends AuthUserRecord {
  encrypted_password: string | null;
}

export interface NewAuthUser {
  email: string;
  encrypted_password: string;
  user_metadata?: Record<string, unknown>;
  confirmed?: boolean;
}

/** Usuario con la forma que devolvía Supabase Auth (GoTrue) al frontend. */
export interface PublicUser {
  id: string;
  aud: 'authenticated';
  role: 'authenticated';
  email: string | null;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
  identities: { provider: 'email'; identity_id: string }[];
  created_at: string;
  updated_at: string;
}

/** Sesión con la forma de Supabase Auth. */
export interface Session {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  expires_at: number;
  refresh_token: string;
  user: PublicUser;
}
