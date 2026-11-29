import type { AcademyCourse } from '../../../generated/prisma-sellers/client.js';
import type { CourseInput } from './academy.schemas.js';

export interface AcademyRepository {
  list(): Promise<AcademyCourse[]>;
  upsertMany(courses: CourseInput[]): Promise<void>;
}

export const ACADEMY_REPOSITORY = Symbol('ACADEMY_REPOSITORY');
