import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import { StrapiAboutSchema } from "@aazucena/api/validators/about";
import { StrapiAnimationSchema } from "@aazucena/api/validators/animation";
import { StrapiAwardsResponseSchema } from "@aazucena/api/validators/awards";
import { StrapiBlogConfigSchema } from "@aazucena/api/validators/blog-config";
import { StrapiExperienceShowcaseSchema } from "@aazucena/api/validators/experience-showcase";
import { StrapiExperiencesResponseSchema } from "@aazucena/api/validators/experiences";
import { StrapiHeroSchema } from "@aazucena/api/validators/hero";
import { StrapiMaintenanceSchema } from "@aazucena/api/validators/maintenance";
import { StrapiPreloaderConfigSchema } from "@aazucena/api/validators/preloader";
import { StrapiShowcaseSchema } from "@aazucena/api/validators/project-showcase";
import { StrapiServicesResponseSchema } from "@aazucena/api/validators/services";
import { StrapiSkillShowcaseSchema } from "@aazucena/api/validators/skill-showcase";
import { StrapiSkillsResponseSchema } from "@aazucena/api/validators/skills";
import { StrapiTestimonialsResponseSchema } from "@aazucena/api/validators/testimonials";
import { StrapiWebsiteConfigSchema } from "@aazucena/api/validators/website-config";
import { StrapiHomepageSchema } from "@aazucena/api/validators/homepage";
import { NavigationRenderResponseSchema } from "@aazucena/api/validators/navigation";
import { StrapiPortfolioSchema } from "@aazucena/api/validators/portfolio";
import { StrapiPostsResponseSchema } from "@aazucena/api/validators/posts";
import { StrapiProjectsResponseSchema } from "@aazucena/api/validators/projects";

const FIXTURES = fileURLToPath(new URL("../fixtures/strapi", import.meta.url));

/**
 * Each fixture maps to the validator its API module parses with. `unwrap`
 * says whether the module parses `response.data` (single types) or the whole
 * response (collections, the navigation tree).
 */
const VALIDATORS: Record<string, { schema: ZodType; unwrap: boolean }> = {
  "about.json": { schema: StrapiAboutSchema, unwrap: true },
  "animation.json": { schema: StrapiAnimationSchema, unwrap: true },
  "awards.json": { schema: StrapiAwardsResponseSchema, unwrap: false },
  "blog.json": { schema: StrapiBlogConfigSchema, unwrap: true },
  "experience-showcase.json": {
    schema: StrapiExperienceShowcaseSchema,
    unwrap: true,
  },
  "experiences.json": {
    schema: StrapiExperiencesResponseSchema,
    unwrap: false,
  },
  "maintenance.json": { schema: StrapiMaintenanceSchema, unwrap: true },
  "preloader.json": { schema: StrapiPreloaderConfigSchema, unwrap: true },
  "project-showcase.json": { schema: StrapiShowcaseSchema, unwrap: true },
  "services.json": { schema: StrapiServicesResponseSchema, unwrap: false },
  "skill-showcase.json": { schema: StrapiSkillShowcaseSchema, unwrap: true },
  "skills.json": { schema: StrapiSkillsResponseSchema, unwrap: false },
  "testimonials.json": {
    schema: StrapiTestimonialsResponseSchema,
    unwrap: false,
  },
  "website-configuration.json": {
    schema: StrapiWebsiteConfigSchema,
    unwrap: true,
  },
  "homepage.json": { schema: StrapiHomepageSchema, unwrap: true },
  "portfolio.json": { schema: StrapiPortfolioSchema, unwrap: true },
  "hero.json": { schema: StrapiHeroSchema, unwrap: true },
  "posts.json": { schema: StrapiPostsResponseSchema, unwrap: false },
  "projects.json": { schema: StrapiProjectsResponseSchema, unwrap: false },
  "navigation__render__footer-navigation.json": {
    schema: NavigationRenderResponseSchema,
    unwrap: false,
  },
  "navigation__render__main-navigation.json": {
    schema: NavigationRenderResponseSchema,
    unwrap: false,
  },
};

const files = readdirSync(FIXTURES).filter((name) => name.endsWith(".json"));

describe("strapi fixtures match the validators", () => {
  it("has a fixture for every mapped path", () => {
    expect(files.sort()).toEqual(Object.keys(VALIDATORS).sort());
  });

  it.each(Object.keys(VALIDATORS))(
    "%s parses through its validator",
    (name) => {
      const entry = VALIDATORS[name];
      expect(entry, `no validator mapped for ${name}`).toBeDefined();
      const json: unknown = JSON.parse(
        readFileSync(join(FIXTURES, name), "utf8"),
      );
      const body = entry!.unwrap ? (json as { data: unknown }).data : json;
      const result = entry!.schema.safeParse(body);
      expect(result.success ? [] : result.error.issues).toEqual([]);
    },
  );

  it("homepage serves the 8 sections, hero first", () => {
    const json = JSON.parse(
      readFileSync(join(FIXTURES, "homepage.json"), "utf8"),
    ) as {
      data: { sections: { name: string }[] };
    };
    expect(json.data.sections.map((s) => s.name)).toEqual([
      "hero",
      "about",
      "projects",
      "experiences",
      "skills",
      "testimonials",
      "blog",
      "awards",
    ]);
  });
});
