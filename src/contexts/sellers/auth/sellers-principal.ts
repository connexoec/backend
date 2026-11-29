/** Identidad autenticada de sellers (contenido del JWT). */
export interface SellersPrincipal {
  sub: string;
  email: string | null;
  role: string;
}
