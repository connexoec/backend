import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import type { AcademyRepository } from './academy.repository.js';
import type { CourseInput } from './academy.schemas.js';

@Injectable()
export class PrismaAcademyRepository implements AcademyRepository {
  constructor(private readonly db: SellersPrismaService) {}

  list() {
    return this.db.academyCourse.findMany();
  }

  async upsertMany(courses: CourseInput[]) {
    await this.db.$transaction(
      courses.map(({ id, questions, ...rest }) => {
        const data = {
          ...rest,
          ...(questions !== undefined && {
            questions: questions as Prisma.InputJsonValue,
          }),
        };
        return this.db.academyCourse.upsert({
          where: { id },
          create: { id, ...data },
          update: data,
        });
      }),
    );
  }
}
