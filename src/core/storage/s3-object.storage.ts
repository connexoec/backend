import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  ObjectExistsError,
  type ObjectStorage,
  type StoredObject,
} from './object-storage.js';

const isMissing = (error: unknown) =>
  error instanceof S3ServiceException &&
  (error.$metadata.httpStatusCode === 404 ||
    error.name === 'NoSuchKey' ||
    error.name === 'NotFound');

/** ObjectStorage sobre cualquier servicio compatible con S3. */
@Injectable()
export class S3ObjectStorage implements ObjectStorage, OnModuleDestroy {
  private readonly client: S3Client;
  private readonly prefix: string;

  constructor(config: ConfigService<Env, true>) {
    this.prefix = config.get('STORAGE_BUCKET_PREFIX', { infer: true });
    this.client = new S3Client({
      endpoint: config.get('STORAGE_ENDPOINT', { infer: true }),
      region: config.get('STORAGE_REGION', { infer: true }),
      forcePathStyle: config.get('STORAGE_FORCE_PATH_STYLE', { infer: true }),
      credentials: {
        accessKeyId: config.get('STORAGE_ACCESS_KEY', { infer: true }),
        secretAccessKey: config.get('STORAGE_SECRET_KEY', { infer: true }),
      },
    });
  }

  async put(
    bucket: string,
    key: string,
    body: Buffer,
    options: { contentType: string; upsert: boolean; cacheControl?: string },
  ) {
    if (!options.upsert && (await this.exists(bucket, key)))
      throw new ObjectExistsError(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName(bucket),
        Key: key,
        Body: body,
        ContentType: options.contentType,
        CacheControl: options.cacheControl,
      }),
    );
  }

  async get(bucket: string, key: string): Promise<StoredObject | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucketName(bucket), Key: key }),
      );
      return {
        body: res.Body as Readable,
        contentType: res.ContentType,
        contentLength: res.ContentLength,
        etag: res.ETag,
        lastModified: res.LastModified,
      };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async remove(bucket: string, keys: string[]) {
    const existing: string[] = [];
    for (const key of keys)
      if (await this.exists(bucket, key)) existing.push(key);
    if (existing.length) {
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucketName(bucket),
          Delete: { Objects: existing.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
    return existing;
  }

  async ensureBuckets(buckets: readonly string[]) {
    for (const bucket of buckets) {
      const Bucket = this.bucketName(bucket);
      try {
        await this.client.send(new HeadBucketCommand({ Bucket }));
      } catch (error) {
        if (!isMissing(error)) throw error;
        await this.client.send(new CreateBucketCommand({ Bucket }));
      }
    }
  }

  onModuleDestroy() {
    this.client.destroy();
  }

  private async exists(bucket: string, key: string) {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucketName(bucket), Key: key }),
      );
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
  }

  private bucketName(bucket: string) {
    return `${this.prefix}${bucket}`;
  }
}
