import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ProfileRecord } from '../profiles/profile.types.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import { MasterAdminPolicy } from '../shared/master-admin.policy.js';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../shared/password-hasher.js';
import {
  DEFAULT_MEMBER_PASSWORD,
  GLOBAL_SEDE,
  ROLES,
} from '../shared/sellers.constants.js';
import type { SellersPrincipal } from './sellers-principal.js';
import { SellersTokenService } from './sellers-token.service.js';

export type SessionUser = ProfileRecord & { permiso_eliminar_sede?: boolean };

export interface LoginResult {
  user: SessionUser;
  token: string;
}

/** Rol elegido en la pantalla de login → rol real. */
const UI_ROLE_MAP: Record<string, string> = {
  VENDEDOR: ROLES.SELLER,
  DISTRIBUIDOR: ROLES.DISTRIBUTOR,
};

/**
 * dataService.login, resuelto en el servidor con claves hasheadas.
 * Mensajes de error idénticos a los originales.
 */
@Injectable()
export class LoginService {
  constructor(
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    private readonly master: MasterAdminPolicy,
    private readonly tokens: SellersTokenService,
  ) {}

  async login(
    rawEmail: string,
    rawPassword: string,
    selectedRole?: string | null,
  ) {
    const email = (rawEmail || '').trim().toLowerCase();
    const password = (rawPassword || '').trim();

    if (this.master.matchesCredentials(email, password)) {
      return this.issue({
        ...(await this.findOrCreateMaster(email, password)),
        permiso_eliminar_sede: true,
        sede_asignada: GLOBAL_SEDE,
      });
    }

    const user = await this.verifyCredentials(email, password);

    const expectedRole = selectedRole ? UI_ROLE_MAP[selectedRole] : undefined;
    if (expectedRole && user.role !== expectedRole) {
      const label = user.role === ROLES.SELLER ? 'Vendedor' : 'Distribuidor';
      throw new ForbiddenException(
        `Acceso denegado. Tu cuenta está registrada como ${label}.`,
      );
    }

    return this.issue(user);
  }

  /**
   * dataService.getProfileByEmail: el Super Admin "entra como" otra cuenta sin
   * su contraseña. Antes leía el perfil directo de Supabase; aquí además emite
   * el token de esa cuenta, y solo para un Super Admin.
   */
  async impersonate(
    requester: SellersPrincipal,
    rawEmail: string,
  ): Promise<LoginResult> {
    if (requester.role !== ROLES.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Solo el Super Admin puede entrar como otra cuenta.',
      );
    }
    const email = (rawEmail || '').trim().toLowerCase();
    const target = await this.profiles.findByEmail(email);
    if (!target) throw new NotFoundException('Perfil no encontrado');
    if (target.role === ROLES.SUPER_ADMIN) {
      throw new ForbiddenException('No se puede entrar como otro Super Admin.');
    }
    return this.issue(target);
  }

  private async verifyCredentials(
    email: string,
    password: string,
  ): Promise<ProfileRecord> {
    const candidates = await this.profiles.findLoginCandidates(email);
    if (candidates.length === 0) {
      throw new NotFoundException(
        'No existe ninguna cuenta con ese correo. Revísalo o pide al administrador que la cree.',
      );
    }

    // Igual que el original: si hay coincidencia exacta del correo, solo cuentan esas.
    const exact = candidates.filter((c) => c.email === email);
    for (const { password_hash, ...profile } of exact.length
      ? exact
      : candidates) {
      if (await this.hasher.verify(password, password_hash)) return profile;
    }
    throw new UnauthorizedException(
      `La contraseña no coincide. Si la cuenta es nueva, la clave temporal es: ${DEFAULT_MEMBER_PASSWORD}`,
    );
  }

  private async findOrCreateMaster(
    email: string,
    password: string,
  ): Promise<ProfileRecord> {
    const existing = await this.profiles.findByEmail(email);
    if (existing) return existing;
    return this.profiles.create({
      full_name: 'Super Admin',
      email,
      password_hash: await this.hasher.hash(password),
      role: ROLES.SUPER_ADMIN,
      is_certified: true,
      wallet_balance: 0,
      parent_id: null,
    });
  }

  private async issue(user: SessionUser): Promise<LoginResult> {
    const token = await this.tokens.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    return { user, token };
  }
}
