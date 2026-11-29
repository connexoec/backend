import { resolveFileSecrets } from './file-secrets.js';

describe('resolveFileSecrets', () => {
  const files: Record<string, string> = {
    '/run/secrets/jwt': '  secreto-de-archivo\n',
  };
  const read = (path: string) => {
    if (!(path in files)) throw new Error('ENOENT');
    return files[path];
  };

  it('lee VAR_FILE y lo expone como VAR sin espacios', () => {
    const env = resolveFileSecrets(
      { SELLERS_JWT_SECRET_FILE: '/run/secrets/jwt' },
      read,
    );
    expect(env.SELLERS_JWT_SECRET).toBe('secreto-de-archivo');
  });

  it('la variable directa tiene prioridad sobre el archivo', () => {
    const env = resolveFileSecrets(
      {
        SELLERS_JWT_SECRET: 'directo',
        SELLERS_JWT_SECRET_FILE: '/run/secrets/jwt',
      },
      read,
    );
    expect(env.SELLERS_JWT_SECRET).toBe('directo');
  });

  it('falla con un mensaje claro si el archivo no existe', () => {
    expect(() => resolveFileSecrets({ X_FILE: '/no/existe' }, read)).toThrow(
      'No se pudo leer X_FILE (/no/existe)',
    );
  });
});
