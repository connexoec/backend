import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  OBJECT_STORAGE,
  ObjectExistsError,
  type ObjectStorage,
} from '../../../core/storage/object-storage.js';

/**
 * Buckets del proyecto Supabase de clients (todos públicos, sin límite propio).
 * La app sube solo a `assets`; `profiles` y `links` se conservan por paridad.
 */
export const CLIENTS_BUCKETS = ['assets', 'profiles', 'links'] as const;
export type ClientsBucket = (typeof CLIENTS_BUCKETS)[number];

/** Límite global de Supabase Storage por archivo. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** cacheControl por defecto de supabase-js (`'3600'`). */
export const DEFAULT_CACHE_CONTROL = 'max-age=3600';

export const StorageMessages = {
  bucketNotFound: 'Bucket not found',
  objectNotFound: 'Object not found',
  duplicate: 'The resource already exists',
  invalidKey: 'Invalid key',
} as const;

/**
 * Reglas de las políticas de storage.objects: lectura pública en los tres
 * buckets; subir, reemplazar y borrar, cualquier usuario autenticado.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  constructor(
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async onModuleInit() {
    await this.storage.ensureBuckets(CLIENTS_BUCKETS);
  }

  /** storage.from(bucket).upload(path, file, { upsert, contentType }) */
  async upload(
    bucket: string,
    path: string,
    body: Buffer,
    contentType: string,
    upsert: boolean,
  ) {
    const key = this.validate(bucket, path);
    try {
      await this.storage.put(bucket, key, body, {
        contentType: contentType || 'text/plain;charset=UTF-8',
        upsert,
        cacheControl: DEFAULT_CACHE_CONTROL,
      });
    } catch (error) {
      if (error instanceof ObjectExistsError)
        throw new ConflictException(StorageMessages.duplicate);
      throw error;
    }
    return { path: key, fullPath: `${bucket}/${key}` };
  }

  /** storage.from(bucket).remove(paths) → objetos que se borraron */
  async remove(bucket: string, paths: string[]) {
    const keys = paths.map((p) => this.validate(bucket, p));
    const removed = await this.storage.remove(bucket, keys);
    return removed.map((name) => ({ name, bucket_id: bucket }));
  }

  /** Lectura pública: lo que servía /storage/v1/object/public/<bucket>/<ruta>. */
  async download(bucket: string, path: string) {
    const key = this.validate(bucket, path);
    const object = await this.storage.get(bucket, key);
    if (!object) throw new NotFoundException(StorageMessages.objectNotFound);
    return object;
  }

  private validate(bucket: string, path: string): string {
    if (!(CLIENTS_BUCKETS as readonly string[]).includes(bucket)) {
      throw new NotFoundException(StorageMessages.bucketNotFound);
    }
    const key = path.replace(/^\/+/, '');
    if (
      !key ||
      key.split('/').some((segment) => segment === '..' || segment === '')
    ) {
      throw new BadRequestException(StorageMessages.invalidKey);
    }
    return key;
  }
}
