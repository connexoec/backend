import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import {
  ACADEMY_REPOSITORY,
  type AcademyRepository,
} from './academy.repository.js';
import { type CourseInput, coursesSchema } from './academy.schemas.js';

/**
 * Academia (dataService.getAcademyCourses/saveAcademyCourses). Si la tabla está
 * vacía devuelve []: los cursos por defecto siguen viviendo en el frontend.
 */
@SellersAuth()
@Controller('sellers/academy/courses')
export class AcademyController {
  constructor(
    @Inject(ACADEMY_REPOSITORY) private readonly courses: AcademyRepository,
  ) {}

  @Get()
  list() {
    return this.courses.list();
  }

  @Put()
  async save(@Body({ schema: coursesSchema }) body: CourseInput[]) {
    await this.courses.upsertMany(body);
    return { ok: true };
  }
}
