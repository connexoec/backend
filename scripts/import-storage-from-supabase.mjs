#!/usr/bin/env node
// Copia los archivos de Supabase Storage (clients) al almacenamiento S3 propio.
//
//   SOURCE_DB_URL      Postgres de Supabase con rol de SOLO LECTURA (lista storage.objects)
//   SOURCE_PUBLIC_URL  https://<ref>.supabase.co (los buckets son públicos: se descarga por URL)
//   STORAGE_*          mismas variables que el backend (destino)
//
//   node scripts/import-storage-from-supabase.mjs [--bucket assets] [--limit N] [--dry-run]
//
// - En Supabase solo hace SELECT y descargas públicas.
// - Conserva la ruta exacta y el Content-Type de cada objeto. Las URLs guardadas
//   en los datos siguen sirviendo con solo cambiar el dominio.
// - Es idempotente: salta los objetos que ya existen en el destino con el mismo tamaño.
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import pg from 'pg';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const required = (name) => {
  const value = process.env[name];
  if (!value) {
    console.error(`Falta ${name}`);
    process.exit(1);
  }
  return value;
};

const bucket = option('bucket', 'assets');
const limit = Number(option('limit', '0')) || null;
const dryRun = flag('dry-run');
const sourcePublic = required('SOURCE_PUBLIC_URL').replace(/\/+$/, '');
const prefix = process.env.STORAGE_BUCKET_PREFIX ?? 'connexo-';

const s3 = new S3Client({
  endpoint: process.env.STORAGE_ENDPOINT || undefined,
  region: process.env.STORAGE_REGION ?? 'us-east-1',
  forcePathStyle: (process.env.STORAGE_FORCE_PATH_STYLE ?? 'true') === 'true',
  credentials: {
    accessKeyId: required('STORAGE_ACCESS_KEY'),
    secretAccessKey: required('STORAGE_SECRET_KEY'),
  },
});

const db = new pg.Client({ connectionString: required('SOURCE_DB_URL') });
await db.connect();
await db.query('BEGIN TRANSACTION READ ONLY');
const { rows } = await db.query(
  `SELECT name, metadata->>'mimetype' AS mimetype, (metadata->>'size')::bigint AS size
     FROM storage.objects WHERE bucket_id = $1 ORDER BY name ${limit ? 'LIMIT ' + limit : ''}`,
  [bucket],
);
await db.query('COMMIT');
await db.end();

const encodePath = (name) => name.split('/').map(encodeURIComponent).join('/');
const target = `${prefix}${bucket}`;
let copied = 0;
let skipped = 0;
let failed = 0;

for (const { name, mimetype, size } of rows) {
  try {
    const head = await s3
      .send(new HeadObjectCommand({ Bucket: target, Key: name }))
      .catch(() => null);
    if (head && Number(head.ContentLength) === Number(size)) {
      skipped++;
      continue;
    }
    if (dryRun) {
      copied++;
      continue;
    }
    const res = await fetch(`${sourcePublic}/storage/v1/object/public/${bucket}/${encodePath(name)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = Buffer.from(await res.arrayBuffer());
    await s3.send(
      new PutObjectCommand({
        Bucket: target,
        Key: name,
        Body: body,
        ContentType: mimetype || res.headers.get('content-type') || 'application/octet-stream',
        CacheControl: 'max-age=3600',
      }),
    );
    copied++;
  } catch (error) {
    failed++;
    console.error(`✗ ${name}: ${error.message}`);
  }
}

console.log(
  `${bucket}: ${rows.length} objetos · ${dryRun ? 'a copiar' : 'copiados'} ${copied} · ya estaban ${skipped} · fallidos ${failed}`,
);
process.exit(failed ? 1 : 0);
