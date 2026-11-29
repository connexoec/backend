import { z } from 'zod';

export const courseSchema = z.object({
  id: z.coerce.string(),
  title: z.string().nullish(),
  type: z.string().nullish(),
  url: z.string().nullish(),
  duration: z.string().nullish(),
  description: z.string().nullish(),
  questions: z.unknown().optional(),
});

export const coursesSchema = z.array(courseSchema);

export type CourseInput = z.infer<typeof courseSchema>;
