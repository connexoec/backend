import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { SellersPrincipal } from './sellers-principal.js';

@Injectable()
export class SellersTokenService {
  constructor(private readonly jwt: JwtService) {}

  sign(principal: SellersPrincipal): Promise<string> {
    return this.jwt.signAsync({ ...principal });
  }

  /** Devuelve la identidad o null si el token es inválido o expiró. */
  async verify(token: string): Promise<SellersPrincipal | null> {
    try {
      const { sub, email, role } =
        await this.jwt.verifyAsync<SellersPrincipal>(token);
      return { sub, email, role };
    } catch {
      return null;
    }
  }
}
