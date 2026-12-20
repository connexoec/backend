import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import {
  PublicStorageController,
  StorageController,
} from './storage.controller.js';
import { StorageService } from './storage.service.js';

/** Archivos de clients (antes Supabase Storage, buckets assets/profiles/links). */
@Module({
  imports: [ClientsAuthModule],
  controllers: [StorageController, PublicStorageController],
  providers: [StorageService],
})
export class ClientsStorageModule {}
