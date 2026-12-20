import { BadRequestException } from '@nestjs/common';

/**
 * `RAISE EXCEPTION '<message>' USING ERRCODE = 'P0001', DETAIL = '<details>'`
 * de un trigger. El frontend reconoce el código en `error.message`.
 */
export function triggerError(
  message: string,
  details?: string,
): BadRequestException {
  return new BadRequestException({
    message,
    code: 'P0001',
    details: details ?? null,
  });
}
