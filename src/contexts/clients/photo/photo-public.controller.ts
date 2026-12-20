import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { PhotoPublicService } from './photo-public.service.js';
import { PhotoPackages, PhotoTeamMembers, PhotoWorks } from './photo.tables.js';

const ownerParam = z.uuid();
const str = z.string().nullish();
const int = z.number().int().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const codeBody = z.object({ code: z.string().nullish() });
const rangeQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const galleryBody = z.object({ code: str, pin: str });
const favoritesBody = z.object({
  code: str,
  pin: str,
  favorites: z.unknown().optional(),
  note: str,
  send: z.boolean().optional(),
});
const bookSchema = z.object({
  packageId: z.uuid(),
  date: z.iso.date().nullish(),
  start: str,
  hours: int,
  name: str,
  phone: str,
  email: str,
  locationKind: str,
  locationText: str,
  people: int,
  notes: str,
  photographerId: z.uuid().nullish(),
  campaign: str,
});
const quoteSchema = z.object({
  name: str,
  phone: str,
  email: str,
  sessionType: str,
  eventDate: z.iso.date().nullish(),
  location: str,
  people: int,
  budget: str,
  details: str,
  packageId: z.uuid().nullish(),
  campaign: str,
});

/** Plantilla pública del fotógrafo. */
@ClientsAuth()
@Public()
@Controller('clients/photo/:ownerId')
export class PhotoPublicController {
  constructor(
    private readonly photo: PhotoPublicService,
    private readonly works: PhotoWorks,
    private readonly packages: PhotoPackages,
    private readonly team: PhotoTeamMembers,
  ) {}

  /** Portafolio visible (photo_works_public_read). */
  @Get('works')
  visibleWorks(@Param('ownerId', { schema: ownerParam }) id: string) {
    return this.works.listVisible(id);
  }

  /** Paquetes activos (photo_packages_public_read). */
  @Get('packages')
  activePackages(@Param('ownerId', { schema: ownerParam }) id: string) {
    return this.packages.listActive(id);
  }

  /** Equipo activo (photo_team_public_read). */
  @Get('team')
  activeTeam(@Param('ownerId', { schema: ownerParam }) id: string) {
    return this.team.listActive(id);
  }

  /** get_photo_availability */
  @Get('availability')
  availability(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: rangeQuery }) q: z.infer<typeof rangeQuery>,
  ) {
    return this.photo.availability(id, q.from, q.to);
  }

  /** book_photo_session */
  @Post('bookings')
  @HttpCode(200)
  book(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Body({ schema: bookSchema }) body: z.infer<typeof bookSchema>,
  ) {
    return this.photo.book(id, body);
  }

  /** get_photo_booking_status */
  @Get('bookings/status')
  bookingStatus(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.photo.bookingStatus(id, q.code);
  }

  /** cancel_photo_booking */
  @Post('bookings/cancel')
  @HttpCode(200)
  cancel(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.photo.cancel(id, body.code);
  }

  /** place_photo_quote */
  @Post('quotes')
  @HttpCode(200)
  quote(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Body({ schema: quoteSchema }) body: z.infer<typeof quoteSchema>,
  ) {
    return this.photo.placeQuote(id, body);
  }

  /** get_photo_quote_status */
  @Get('quotes/status')
  quoteStatus(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.photo.quoteStatus(id, q.code);
  }

  /** get_photo_gallery (POST: el PIN no viaja en la URL). */
  @Post('galleries/open')
  @HttpCode(200)
  gallery(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Body({ schema: galleryBody }) body: z.infer<typeof galleryBody>,
  ) {
    return this.photo.gallery(id, body.code, body.pin);
  }

  /** set_photo_favorites */
  @Post('galleries/favorites')
  @HttpCode(200)
  favorites(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Body({ schema: favoritesBody }) body: z.infer<typeof favoritesBody>,
  ) {
    return this.photo.setFavorites(id, body);
  }
}
