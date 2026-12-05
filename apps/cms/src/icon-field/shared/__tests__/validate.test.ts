import { describe, expect, it } from 'vitest';
import { getBrandManifest, iconNames } from '../manifest';
import {
  buildIconPopulate,
  findIconViolations,
  isAcceptedIconValue,
  type SchemaLookup,
} from '../validate';

const icon = { type: 'customField', customField: 'global::icon' };

const schemas: Record<string, { attributes: Record<string, unknown> }> = {
  'api::page.page': {
    attributes: {
      title: { type: 'string' },
      icon,
      links: { type: 'component', repeatable: true, component: 'shared.link' },
      blocks: { type: 'dynamiczone', components: ['blocks.icon-card', 'blocks.text'] },
      section: { type: 'component', repeatable: false, component: 'shared.section' },
      seo: { type: 'component', repeatable: false, component: 'shared.seo' },
    },
  },
  // At runtime Strapi resolves a custom field to its underlying type and keeps `customField`.
  'shared.link': {
    attributes: { label: { type: 'string' }, icon: { type: 'text', customField: 'global::icon' } },
  },
  'shared.section': {
    attributes: { links: { type: 'component', repeatable: true, component: 'shared.link' } },
  },
  'shared.seo': { attributes: { metaTitle: { type: 'string' } } },
  'blocks.icon-card': { attributes: { heading: { type: 'string' }, icon } },
  'blocks.text': { attributes: { body: { type: 'text' } } },
  'api::plain.plain': {
    attributes: {
      title: { type: 'string' },
      seo: { type: 'component', repeatable: false, component: 'shared.seo' },
      other: { type: 'customField', customField: 'plugin::color-picker.color' },
    },
  },
};

const getSchema: SchemaLookup = (uid) => schemas[uid];
const names: ReadonlySet<string> = new Set(['Heart', 'HeartSolid', 'Kofi']);

const svgA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h2"/></svg>';
const svgB = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h4"/></svg>';

describe('isAcceptedIconValue', () => {
  it('accepts a manifest name', () => {
    expect(isAcceptedIconValue('Heart', null, names)).toBe(true);
    expect(isAcceptedIconValue('HeartSolid', 'Heart', names)).toBe(true);
    expect(isAcceptedIconValue('Kofi', undefined, iconNames)).toBe(true);
  });

  it('accepts null and empty string', () => {
    expect(isAcceptedIconValue(null, 'Heart', names)).toBe(true);
    expect(isAcceptedIconValue('', svgA, names)).toBe(true);
    expect(isAcceptedIconValue(undefined, null, names)).toBe(true);
  });

  it('rejects an unknown new name', () => {
    expect(isAcceptedIconValue('NotAnIcon', null, names)).toBe(false);
    expect(isAcceptedIconValue('NotAnIcon', 'Heart', names)).toBe(false);
  });

  it('accepts an unchanged legacy value', () => {
    expect(isAcceptedIconValue(svgA, svgA, names)).toBe(true);
    expect(
      isAcceptedIconValue(
        { name: 'heart', family: 'mynaui' },
        { family: 'mynaui', name: 'heart' },
        names
      )
    ).toBe(true);
    // The text column may hand the stored object back as its JSON string.
    expect(
      isAcceptedIconValue(
        { name: 'heart', family: 'mynaui' },
        '{"name":"heart","family":"mynaui"}',
        names
      )
    ).toBe(true);
    expect(isAcceptedIconValue('OldName', 'OldName', names)).toBe(true);
  });

  it('rejects a changed legacy value', () => {
    expect(isAcceptedIconValue(svgB, svgA, names)).toBe(false);
    expect(isAcceptedIconValue(svgA, null, names)).toBe(false);
    expect(
      isAcceptedIconValue(
        { name: 'star', family: 'mynaui' },
        { name: 'heart', family: 'mynaui' },
        names
      )
    ).toBe(false);
  });
});

describe('findIconViolations', () => {
  const previous = {
    icon: svgA,
    links: [
      { id: 11, label: 'a', icon: svgA },
      { id: 12, label: 'b', icon: 'Heart' },
    ],
    blocks: [
      { __component: 'blocks.icon-card', id: 21, icon: svgB },
      { __component: 'blocks.text', id: 22, body: 'x' },
    ],
    section: { id: 31, links: [{ id: 41, icon: svgB }] },
  };

  it('accepts unchanged legacy values everywhere', () => {
    expect(findIconViolations(previous, previous, 'api::page.page', getSchema, names)).toEqual([]);
  });

  it('validates icons nested in components and dynamic zones', () => {
    const next = {
      title: 'Page',
      icon: svgA,
      links: [
        { id: 11, label: 'a', icon: svgA },
        { id: 12, label: 'b', icon: 'NotAnIcon' },
      ],
      blocks: [
        { __component: 'blocks.icon-card', id: 21, icon: svgA },
        { __component: 'blocks.text', id: 22, body: 'y' },
      ],
      section: { id: 31, links: [{ id: 41, icon: svgB }] },
    };
    expect(findIconViolations(next, previous, 'api::page.page', getSchema, names)).toEqual([
      'links[1].icon',
      'blocks[0].icon',
    ]);
  });

  it('matches repeatable items by id, not by position', () => {
    const next = {
      links: [
        { id: 12, icon: 'Heart' },
        { id: 11, icon: svgA },
      ],
    };
    expect(findIconViolations(next, previous, 'api::page.page', getSchema, names)).toEqual([]);
  });

  it('gives items without an id no previous value', () => {
    const next = {
      links: [{ label: 'new', icon: svgA }],
      section: { links: [{ icon: svgB }] },
    };
    expect(findIconViolations(next, previous, 'api::page.page', getSchema, names)).toEqual([
      'links[0].icon',
      'section.links[0].icon',
    ]);
  });

  it('matches dynamic-zone items by __component and id', () => {
    const next = {
      blocks: [
        { __component: 'blocks.text', id: 21, body: 'z' },
        { __component: 'blocks.icon-card', id: 22, icon: svgB },
      ],
    };
    expect(findIconViolations(next, previous, 'api::page.page', getSchema, names)).toEqual([
      'blocks[1].icon',
    ]);
  });

  it('skips attributes left out of a partial update', () => {
    expect(
      findIconViolations({ title: 'Only the title' }, previous, 'api::page.page', getSchema, names)
    ).toEqual([]);
  });

  it('checks every value on create', () => {
    const next = {
      icon: 'NotAnIcon',
      links: [{ icon: 'Kofi' }],
      blocks: [{ __component: 'blocks.icon-card', icon: '' }],
    };
    expect(findIconViolations(next, null, 'api::page.page', getSchema, names)).toEqual(['icon']);
  });
});

describe('buildIconPopulate', () => {
  it('buildIconPopulate returns undefined for a type without icons', () => {
    expect(buildIconPopulate('api::plain.plain', getSchema)).toBeUndefined();
    expect(buildIconPopulate('api::missing.missing', getSchema)).toBeUndefined();
  });

  it('buildIconPopulate returns the nested populate for the fixture', () => {
    expect(buildIconPopulate('api::page.page', getSchema)).toEqual({
      links: true,
      blocks: { on: { 'blocks.icon-card': true } },
      section: { populate: { links: true } },
    });
  });

  it('buildIconPopulate returns an empty populate for a top-level icon only', () => {
    expect(buildIconPopulate('blocks.icon-card', getSchema)).toEqual({});
  });
});

describe('brand icons', () => {
  it('iconNames includes a brand name', () => {
    expect(iconNames.has('SiGithub')).toBe(true);
    expect(getBrandManifest().icons.length).toBeGreaterThan(3000);
  });

  it('isAcceptedIconValue accepts a brand name', () => {
    expect(isAcceptedIconValue('SiGithub', undefined, iconNames)).toBe(true);
  });
});
