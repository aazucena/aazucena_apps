import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renamedFieldAttributes } from './fixtures/contract/renamed-field';
import {
  STRAPI_OWN_FIELDS,
  checkContract,
  readStrapiAttributes,
  requiredFields,
} from './helpers/strapi-schema';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const cms = (path: string): string => join(repoRoot, 'apps/cms/src', path);

const type = (name: string): string => `api/${name}/content-types/${name}/schema.json`;
const component = (path: string): string => `components/${path}.json`;

/** Validators that describe a CMS content type or component, with the schema file each one reads. */
const CONTRACT_TABLE: Record<string, string> = {
  StrapiAboutSchema: type('about'),
  StrapiAnalyticSchema: type('analytic'),
  StrapiAnimationSchema: type('animation'),
  StrapiAwardSchema: type('award'),
  StrapiBlogConfigSchema: type('blog'),
  StrapiCompositionSchema: type('composition'),
  StrapiContactFormSchema: type('contact-form'),
  StrapiEasterEggCompletionSchema: type('easter-egg-completion'),
  StrapiEducationSchema: type('education'),
  StrapiExperienceSchema: type('experience'),
  StrapiExperienceShowcaseSchema: type('experience-showcase'),
  StrapiFormSubmissionSchema: type('form-submission'),
  StrapiHeroSchema: type('hero'),
  StrapiHomepageSchema: type('homepage'),
  StrapiJourneySchema: type('journey'),
  StrapiMaintenanceSchema: type('maintenance'),
  StrapiMusicGenreSchema: type('music-genre'),
  PageSchema: type('page'),
  StrapiPortfolioSchema: type('portfolio'),
  StrapiPostSchema: type('post'),
  StrapiPreloaderConfigSchema: type('preloader'),
  StrapiProjectSchema: type('project'),
  StrapiShowcaseSchema: type('project-showcase'),
  StrapiPromptSchema: type('prompt'),
  StrapiServiceSchema: type('service'),
  StrapiSkillSchema: type('skill'),
  StrapiSkillCategorySchema: type('skill-category'),
  StrapiSkillShowcaseSchema: type('skill-showcase'),
  StrapiTestimonialSchema: type('testimonial'),
  StrapiThemeSchema: type('theme'),
  StrapiWebsiteConfigSchema: type('website-configuration'),
  ImageElementSchema: component('ui/image-element'),
  TagSchema: component('ui/tag'),
  StrapiTagSchema: component('ui/tag'),
  CTAButtonSchema: component('ui/cta-button'),
  CardLinkSchema: component('ui/card-link'),
  CtaSectionSchema: component('ui/cta-section'),
  LoadingStepSchema: component('ui/loading-step'),
  TechStackSchema: component('ui/tech-stack-item'),
  StatsSchema: component('content/stats'),
  AchievementSchema: component('content/achievement'),
  SectionSchema: component('content/section'),
  NarrativeItemSchema: component('content/narrative-item'),
  PhaseItemSchema: component('content/phase-item'),
  FocusAreaSchema: component('content/focus-area'),
  WorkflowItemSchema: component('content/workflow-item'),
  LanguageItemSchema: component('content/language-item'),
  WorkingStyleItemSchema: component('content/working-style-item'),
  AudioMetadataSchema: component('media/audio-metadata'),
  OpenGraphSchema: component('shared/open-graph'),
  SeoSchema: component('shared/seo'),
  PageHeaderSchema: component('shared/page-header'),
  SocialLinkSchema: component('shared/social-links'),
  StreamingLinkSchema: component('shared/streaming-link'),
  WebLinkSchema: component('shared/web-link'),
};

/** Exports that are not a one-to-one view of a CMS schema, each with its reason. */
const WRAPPER = 'response wrapper ({ data, meta }) around a mapped entry schema';
const NOT_CMS: Record<string, string> = {
  StrapiAwardsResponseSchema: WRAPPER,
  StrapiCompositionsResponseSchema: WRAPPER,
  StrapiEducationResponseSchema: WRAPPER,
  StrapiExperiencesResponseSchema: WRAPPER,
  StrapiPostsResponseSchema: WRAPPER,
  StrapiProjectsResponseSchema: WRAPPER,
  StrapiPromptsResponseSchema: WRAPPER,
  StrapiServicesResponseSchema: WRAPPER,
  StrapiSkillCategoriesResponseSchema: WRAPPER,
  StrapiSkillsResponseSchema: WRAPPER,
  StrapiTestimonialsResponseSchema: WRAPPER,
  StrapiMediaSchema: 'Strapi upload plugin file entry, not a schema in apps/cms',
  WebLinkArraySchema: 'array of WebLinkSchema, which is mapped',
  SkillWithCategorySchema: 'portfolio-only shape: a skill joined to its category after transform',
  NavigationItemSchema: 'navigation plugin render output; the plugin owns its schema, not apps/cms',
  NavigationSchema: 'navigation plugin response; the plugin owns its schema, not apps/cms',
  NavigationRenderResponseSchema: 'array of NavigationItemSchema from the navigation plugin',
  TelemetryEventPayloadSchema: 'analytics ingestion payload sent to ClickHouse, not CMS content',
  AiEventPayloadSchema: 'analytics ingestion payload sent to ClickHouse, not CMS content',
  MusicPlaybackPayloadSchema: 'analytics ingestion payload sent to ClickHouse, not CMS content',
  SystemIntegrityPayloadSchema: 'analytics ingestion payload sent to ClickHouse, not CMS content',
  AiTrajectoryPayloadSchema: 'analytics ingestion payload sent to ClickHouse, not CMS content',
  IngestionPayloadSchema: 'union of the analytics ingestion payloads, not CMS content',
  SentryWebhookPayloadSchema: 'third-party webhook body (Sentry), not CMS content',
  VercelLogEntrySchema: 'third-party webhook body (Vercel log drain), not CMS content',
  StripeEventSchema: 'third-party webhook body (Stripe), not CMS content',
  KofiWebhookSchema: 'third-party webhook body (Ko-fi), not CMS content',
};

/** Real mismatches between a validator and the CMS, pinned until one side is fixed. */
const KNOWN_MISMATCHES: Record<string, string[]> = {};

// Read every validator file, not the barrel: `services.ts` is missing from `validators/index.ts`.
const validatorsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../validators');
const modules = await Promise.all(
  readdirSync(validatorsDir)
    .filter((file) => file.endsWith('.ts') && file !== 'index.ts')
    .map((file) => import(pathToFileURL(join(validatorsDir, file)).href) as Promise<object>),
);
const exported: Record<string, unknown> = Object.assign({}, ...modules);
const schemaExports = Object.entries(exported).filter(
  (entry): entry is [string, z.ZodType] =>
    entry[0].endsWith('Schema') && entry[1] instanceof z.ZodType,
);
const schemaNamed = (name: string): z.ZodObject => exported[name] as z.ZodObject;

describe('CMS contract', () => {
  it('every content-type validator is mapped or explicitly excused', () => {
    const unlisted = schemaExports
      .map(([name]) => name)
      .filter((name) => !(name in CONTRACT_TABLE) && !(name in NOT_CMS));
    expect(unlisted).toEqual([]);
    for (const name of [...Object.keys(CONTRACT_TABLE), ...Object.keys(NOT_CMS)]) {
      expect(
        schemaExports.map(([n]) => n),
        `${name} is not exported`,
      ).toContain(name);
    }
    for (const name of Object.keys(CONTRACT_TABLE)) {
      expect(name in NOT_CMS, `${name} is in both lists`).toBe(false);
    }
  });

  it.each(Object.entries(CONTRACT_TABLE))(
    "%s's required fields exist in %s with a compatible type",
    (name, path) => {
      expect(existsSync(cms(path)), `${path} exists`).toBe(true);
      const schema = schemaNamed(name);
      const problems = checkContract(schema, readStrapiAttributes(cms(path)), STRAPI_OWN_FIELDS);
      expect(problems).toEqual(KNOWN_MISMATCHES[name] ?? []);
    },
  );

  it('a renamed CMS field fails the contract', () => {
    const problems = checkContract(
      schemaNamed('StrapiTestimonialSchema'),
      renamedFieldAttributes,
      STRAPI_OWN_FIELDS,
    );
    expect(problems).toEqual(['author: missing']);
    expect(requiredFields(schemaNamed('StrapiTestimonialSchema'))).toContain('author');
  });

  it('a changed CMS field type fails the contract', () => {
    const attrs = { ...renamedFieldAttributes, author: { type: 'integer' } };
    expect(checkContract(schemaNamed('StrapiTestimonialSchema'), attrs, STRAPI_OWN_FIELDS)).toEqual(
      ['author: zod string vs strapi integer'],
    );
  });
});
