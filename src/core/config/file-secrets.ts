import { readFileSync } from 'node:fs';

const FILE_SUFFIX = '_FILE';

/**
 * Permite entregar cualquier variable como archivo (Docker/Kubernetes secrets):
 * `SELLERS_JWT_SECRET_FILE=/run/secrets/sellers_jwt` se lee y se expone como
 * `SELLERS_JWT_SECRET`. Si la variable ya viene definida directamente, gana esa.
 */
export function resolveFileSecrets(
  env: Record<string, unknown>,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): Record<string, unknown> {
  const resolved = { ...env };
  for (const [key, value] of Object.entries(env)) {
    if (!key.endsWith(FILE_SUFFIX) || typeof value !== 'string' || value === '')
      continue;
    const target = key.slice(0, -FILE_SUFFIX.length);
    if (resolved[target] !== undefined && resolved[target] !== '') continue;
    try {
      resolved[target] = readFile(value).trim();
    } catch (error) {
      throw new Error(
        `No se pudo leer ${key} (${value}): ${(error as Error).message}`,
      );
    }
  }
  return resolved;
}
