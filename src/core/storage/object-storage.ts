import type { Readable } from 'node:stream';

export interface StoredObject {
  body: Readable;
  contentType: string | undefined;
  contentLength: number | undefined;
  etag: string | undefined;
  lastModified: Date | undefined;
}

/** El objeto ya existe y se pidió no sobrescribir (upsert: false). */
export class ObjectExistsError extends Error {}

/** Almacenamiento de archivos por bucket lógico (independiente del proveedor). */
export interface ObjectStorage {
  put(
    bucket: string,
    key: string,
    body: Buffer,
    options: { contentType: string; upsert: boolean; cacheControl?: string },
  ): Promise<void>;
  /** null si no existe. */
  get(bucket: string, key: string): Promise<StoredObject | null>;
  /** Borra las claves indicadas y devuelve las que existían. */
  remove(bucket: string, keys: string[]): Promise<string[]>;
  /** Crea los buckets que falten. */
  ensureBuckets(buckets: readonly string[]): Promise<void>;
}

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');
