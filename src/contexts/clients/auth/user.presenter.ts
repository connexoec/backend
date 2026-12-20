import type { AuthUserRecord, PublicUser } from './auth-user.types.js';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** auth.users → la forma de usuario que devolvía Supabase Auth. */
export function presentUser(user: AuthUserRecord): PublicUser {
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: iso(user.email_confirmed_at),
    last_sign_in_at: iso(user.last_sign_in_at),
    app_metadata: user.raw_app_meta_data,
    user_metadata: user.raw_user_meta_data,
    identities: [{ provider: 'email', identity_id: user.id }],
    created_at: user.created_at.toISOString(),
    updated_at: user.updated_at.toISOString(),
  };
}
