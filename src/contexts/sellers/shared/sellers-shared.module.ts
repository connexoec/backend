import { Module } from '@nestjs/common';
import { MasterAdminPolicy } from './master-admin.policy.js';
import { BcryptPasswordHasher, PASSWORD_HASHER } from './password-hasher.js';

@Module({
  providers: [
    MasterAdminPolicy,
    { provide: PASSWORD_HASHER, useClass: BcryptPasswordHasher },
  ],
  exports: [MasterAdminPolicy, PASSWORD_HASHER],
})
export class SellersSharedModule {}
