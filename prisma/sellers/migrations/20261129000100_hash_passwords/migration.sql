-- Las contraseñas de sellers se guardan como hash bcrypt.
-- La columna pasa a llamarse password_hash y cada valor se reemplaza por su hash.
-- Se hashea el valor SIN espacios a los extremos porque el login original
-- comparaba `password.trim()` contra `stored.trim()`.
-- Los valores que ya son bcrypt ($2a$/$2b$/$2y$) no se tocan, así que la migración
-- es segura de aplicar sobre datos ya migrados.

ALTER TABLE public.profiles RENAME COLUMN password TO password_hash;

UPDATE public.profiles
SET password_hash = crypt(btrim(password_hash), gen_salt('bf', 10))
WHERE password_hash IS NOT NULL
  AND password_hash !~ '^\$2[aby]\$';
