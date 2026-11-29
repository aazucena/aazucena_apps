import { z } from 'zod';
import { fetchStrapi } from '../services/strapi';
import { StrapiExperiencesResponseSchema } from '../validators/experiences';
import { transformExperiences, DEFAULT_EXPERIENCES } from '../transformers/experiences';
import type { Experience } from '@aazucena/types';

/**
 * Fetches all experiences from Strapi CMS. Replies are cached in-process for 5
 * minutes; `{ fresh: true }` skips that cache (the knowledge export needs current rows).
 */
export async function getExperiences(options: { fresh?: boolean } = {}): Promise<Experience[]> {
  try {
    const response = await fetchStrapi('experiences', {
      query: {
        populate: {
          achievements: true,
          companyLogo: { populate: ['src'] },
          skillsUsed: {
            populate: ['category'],
          },
          relatedLinks: true,
          projects: true,
        },
        sort: ['startDate:desc'],
        pagination: {
          pageSize: 100,
        },
      },
      cache: options.fresh ? 'no-store' : 'force-cache',
    });

    const validatedData = StrapiExperiencesResponseSchema.parse(response);
    return transformExperiences(validatedData.data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('[Experiences] Invalid CMS data:', error.issues);
    } else {
      console.error('[Experiences] Failed to fetch:', error);
    }
    return DEFAULT_EXPERIENCES;
  }
}
