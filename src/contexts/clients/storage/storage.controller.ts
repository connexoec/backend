import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { StorageService } from './storage.service.js';

const uploadQuery = z.object({
  upsert: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
const removeSchema = z.object({ prefixes: z.array(z.string().min(1)).min(1) });

/** Express 5 entrega el comodín `*path` como lista de segmentos. */
const joinPath = (path: string | string[]) =>
  Array.isArray(path) ? path.join('/') : path;

/** Escritura en Storage (reemplaza a supabase.storage.from(bucket).upload/remove). */
@ClientsAuth()
@Controller('clients/storage')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  /** upload: el cuerpo es el archivo tal cual; el tipo va en Content-Type. */
  @Put(':bucket/*path')
  upload(
    @Param('bucket') bucket: string,
    @Param('path') path: string | string[],
    @Query({ schema: uploadQuery }) query: z.infer<typeof uploadQuery>,
    @Headers('content-type') contentType: string | undefined,
    @Body() body: unknown,
  ) {
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new BadRequestException('El cuerpo debe ser el archivo');
    }
    return this.storage.upload(
      bucket,
      joinPath(path),
      body,
      contentType ?? '',
      query.upsert,
    );
  }

  /** remove(paths) */
  @Delete(':bucket')
  remove(
    @Param('bucket') bucket: string,
    @Body({ schema: removeSchema }) body: z.infer<typeof removeSchema>,
  ) {
    return this.storage.remove(bucket, body.prefixes);
  }
}

/**
 * Lectura pública en la MISMA ruta que Supabase Storage. Las URLs guardadas en
 * los datos (…/storage/v1/object/public/assets/…) siguen sirviendo con solo
 * cambiar el dominio.
 */
@Controller('storage/v1/object/public')
export class PublicStorageController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get(':bucket/*path')
  async download(
    @Param('bucket') bucket: string,
    @Param('path') path: string | string[],
    @Res({ passthrough: true }) res: Response,
  ) {
    const object = await this.storage.download(bucket, joinPath(path));
    res.set({
      'Content-Type': object.contentType ?? 'application/octet-stream',
      'Cache-Control': 'max-age=3600',
      ...(object.etag && { ETag: object.etag }),
      ...(object.lastModified && {
        'Last-Modified': object.lastModified.toUTCString(),
      }),
      // Las imágenes se incrustan desde el dominio de la app.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return new StreamableFile(object.body, { length: object.contentLength });
  }
}
