import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

/** Inyecta en el handler el usuario que el guard de autenticación dejó en la request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user?: unknown }>();
    return request.user;
  },
);
