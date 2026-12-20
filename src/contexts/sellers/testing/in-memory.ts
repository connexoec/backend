import { randomUUID } from 'node:crypto';
import type { Clock } from '../../../core/time/clock.js';
import type {
  NewProfile,
  ProfileChanges,
  ProfileRecord,
  ProfileWithHash,
} from '../profiles/profile.types.js';
import type { ProfilesRepository } from '../profiles/profiles.repository.js';
import type {
  NewSale,
  SaleChanges,
  SaleFilter,
  SaleRecord,
} from '../sales/sale.types.js';
import type { SalesRepository } from '../sales/sales.repository.js';
import { DuplicateEmailError } from '../shared/errors.js';
import type { PasswordHasher } from '../shared/password-hasher.js';

/** Dobles de prueba en memoria para los tests unitarios de sellers. */

export class FixedClock implements Clock {
  constructor(public current: Date) {}
  now() {
    return new Date(this.current);
  }
}

/** "Hash" reversible y rápido: los unit tests no prueban bcrypt. */
export class FakeHasher implements PasswordHasher {
  hash(plain: string) {
    return Promise.resolve(`hash:${plain.trim()}`);
  }
  verify(plain: string, hash: string | null | undefined) {
    return Promise.resolve(hash === `hash:${plain.trim()}`);
  }
}

export function profile(
  overrides: Partial<ProfileWithHash> = {},
): ProfileWithHash {
  return {
    id: randomUUID(),
    created_at: new Date('2026-01-01T00:00:00Z'),
    full_name: 'Usuario',
    email: `${randomUUID()}@connexo.ec`,
    password_hash: null,
    role: 'SELLER',
    tier: null,
    tier_start_date: null,
    is_certified: true,
    wallet_balance: 0,
    parent_id: null,
    sede_asignada: null,
    badges: null,
    avatar_url: null,
    ruc: null,
    terms_accepted_at: null,
    terms_version: null,
    ...overrides,
  };
}

const strip = ({
  password_hash: _h,
  ...rest
}: ProfileWithHash): ProfileRecord => ({ ...rest });

export class InMemoryProfilesRepository implements ProfilesRepository {
  rows: ProfileWithHash[] = [];

  add(...rows: ProfileWithHash[]) {
    this.rows.push(...rows);
    return this;
  }

  get(id: string) {
    return this.rows.find((r) => r.id === id);
  }

  async findById(id: string) {
    const row = this.get(id);
    return row ? strip(row) : null;
  }
  async findByEmail(email: string) {
    const row = this.rows.find((r) => r.email === email);
    return row ? strip(row) : null;
  }
  async findLoginCandidates(email: string) {
    return this.rows.filter(
      (r) => (r.email ?? '').trim().toLowerCase() === email,
    );
  }
  async listAll() {
    return this.rows.map(strip);
  }
  async listChildren(parentId: string) {
    return this.rows.filter((r) => r.parent_id === parentId).map(strip);
  }
  async listCompliance() {
    return this.rows.map(({ id, ruc, terms_accepted_at, terms_version }) => ({
      id,
      ruc,
      terms_accepted_at,
      terms_version,
    }));
  }
  async childIds(parentId: string) {
    return this.rows.filter((r) => r.parent_id === parentId).map((r) => r.id);
  }
  async superAdminIds() {
    return this.rows.filter((r) => r.role === 'SUPER_ADMIN').map((r) => r.id);
  }
  async create(data: NewProfile) {
    if (data.email && this.rows.some((r) => r.email === data.email)) {
      throw new DuplicateEmailError(data.email);
    }
    const row = profile({
      is_certified: false,
      ...data,
    } as Partial<ProfileWithHash>);
    this.rows.push(row);
    return strip(row);
  }
  async createMany(data: NewProfile[]) {
    return Promise.all(data.map((d) => this.create(d)));
  }
  async update(id: string, changes: ProfileChanges) {
    const row = this.get(id);
    if (!row) return null;
    if (
      changes.email &&
      this.rows.some((r) => r.id !== id && r.email === changes.email)
    ) {
      throw new DuplicateEmailError(changes.email);
    }
    Object.assign(row, changes);
    return strip(row);
  }
  async incrementWallet(id: string, amount: number) {
    const row = this.get(id);
    if (row) row.wallet_balance += amount;
  }
  async decrementWalletFloorZero(id: string, amount: number) {
    const row = this.get(id);
    if (!row) return null;
    row.wallet_balance = Math.max(0, row.wallet_balance - amount);
    return row.wallet_balance;
  }
  async deleteWithDependents(id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => r.id !== id && r.parent_id !== id);
    return this.rows.length < before;
  }
  async deleteAllExceptEmail(email: string) {
    this.rows = this.rows.filter((r) => r.email === email);
  }
}

export function sale(overrides: Partial<SaleRecord> = {}): SaleRecord {
  return {
    id: randomUUID(),
    created_at: new Date(),
    seller_id: null,
    plan_type: 'PRO ANUAL',
    amount: 97,
    commission_earned: 0,
    customer_name: null,
    customer_phone: null,
    customer_email: null,
    customer_company: null,
    customer_notes: null,
    status: 'COMPLETED',
    sede_id: 'sede-ec-1',
    profile_type: 'ESTANDAR',
    ...overrides,
  };
}

export class InMemorySalesRepository implements SalesRepository {
  rows: SaleRecord[] = [];

  constructor(private readonly clock?: Clock) {}

  matches(row: SaleRecord, f: SaleFilter) {
    return (
      (!f.sellerIds ||
        (row.seller_id !== null && f.sellerIds.includes(row.seller_id))) &&
      (!f.since || row.created_at >= f.since) &&
      (!f.planTypeContains ||
        (row.plan_type ?? '')
          .toUpperCase()
          .includes(f.planTypeContains.toUpperCase()))
    );
  }

  async create(data: NewSale) {
    const row = sale({ created_at: this.clock?.now() ?? new Date(), ...data });
    this.rows.push(row);
    return row;
  }
  async createMany(data: NewSale[]) {
    for (const d of data) await this.create(d);
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async list(f: SaleFilter) {
    return this.rows
      .filter((r) => this.matches(r, f))
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  }
  async count(f: SaleFilter) {
    return this.rows.filter((r) => this.matches(r, f)).length;
  }
  async update(id: string, changes: SaleChanges) {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return null;
    Object.assign(row, changes);
    return row;
  }
  async delete(id: string) {
    this.rows = this.rows.filter((r) => r.id !== id);
  }
  async deleteAll() {
    this.rows = [];
  }
}
