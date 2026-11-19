/** Cualquier dependencia externa que pueda verificar su conexión. */
export interface Pingable {
  ping(): Promise<void>;
}
