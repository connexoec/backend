import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Link, Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import {
  OwnedCrud,
  type OwnedCrudOptions,
  ownedChangesSchema,
} from '../shared/owned-crud.js';

export const LINKS_TABLE: OwnedCrudOptions = {
  table: 'links',
  ownerColumn: 'userId',
  columns: Object.values(Prisma.LinkScalarFieldEnum),
};

export const linkChangesSchema = ownedChangesSchema(LINKS_TABLE);

/**
 * Enlaces del perfil. Lectura pública (public_read_links); alta, edición y
 * borrado solo del dueño (owner_*_links).
 */
@Injectable()
export class LinksService extends OwnedCrud<Link> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.link, events, LINKS_TABLE);
  }
}
