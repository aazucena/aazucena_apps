'use strict';

/**
 * Moves stored icon values to the bare names the icon field stores (`Heart`, `HeartSolid`, `Kofi`).
 *
 * Reads every attribute that uses the icon field (the old `plugin::icons-field.icon` id or
 * `global::icon`) in content types and components, plus the navigation items'
 * `additionalFields.icon`. Rows are read and written with `strapi.db.query`, so drafts, published
 * rows and every locale are covered.
 *
 * Run inside the CMS container, after a database backup:
 *   node scripts/migrate-icons.js            dry run (default): counts and the unmatched report
 *   node scripts/migrate-icons.js --write    applies the matches, one transaction per uid
 *   node scripts/migrate-icons.js --check    exits 1 when a stored value is not an icon name
 *   --report <path>                          report path (default .tmp/icon-migration-report.json)
 *
 * Bad arguments exit 2 with the usage before Strapi boots.
 *
 * Unmatched values are left as they are and listed in the report for the owner to re-pick. Stored
 * SVGs for names that now draw a custom icon (Bug, Download, Image, Twitter, ...) never match.
 */

const fs = require('fs');
const path = require('path');

const ICON_FIELDS = new Set(['plugin::icons-field.icon', 'global::icon']);
const NAVIGATION_ITEM = 'plugin::navigation.navigation-item';
const SHARED = path.join(__dirname, '..', 'dist', 'src', 'icon-field', 'shared');

const USAGE =
  'Usage: node scripts/migrate-icons.js [--dry-run | --write | --check] [--report <path>]';

class UsageError extends Error {}

/** Throws a UsageError for bad arguments, so main() exits 2 before Strapi boots. */
function parseArgs(argv) {
  const modes = ['--dry-run', '--write', '--check'].filter((flag) => argv.includes(flag));
  if (modes.length > 1) throw new UsageError(`Pick one of ${modes.join(', ')}`);
  const reportAt = argv.indexOf('--report');
  const report = reportAt >= 0 ? argv[reportAt + 1] : undefined;
  if (reportAt >= 0 && (!report || report.startsWith('--'))) {
    throw new UsageError('--report needs a path');
  }
  return {
    mode: (modes[0] || '--dry-run').slice(2),
    report: report || path.join('.tmp', 'icon-migration-report.json'),
  };
}

/** Every `{ uid, field }` whose attribute is an icon field. */
function iconTargets(strapi) {
  const schemas = { ...strapi.contentTypes, ...strapi.components };
  const targets = [];
  for (const [uid, schema] of Object.entries(schemas)) {
    for (const [field, attribute] of Object.entries(schema.attributes || {})) {
      if (ICON_FIELDS.has(attribute.customField)) targets.push({ uid, field, kind: 'field' });
    }
  }
  if (strapi.contentTypes[NAVIGATION_ITEM]) {
    targets.push({ uid: NAVIGATION_ITEM, field: 'additionalFields.icon', kind: 'navigation' });
  } else {
    console.warn(`! ${NAVIGATION_ITEM} is not registered; navigation icons skipped`);
  }
  return targets.sort((a, b) => `${a.uid}.${a.field}`.localeCompare(`${b.uid}.${b.field}`));
}

async function readRows(strapi, target) {
  if (target.kind === 'navigation') {
    const rows = await strapi.db.query(target.uid).findMany({ select: ['id', 'additionalFields'] });
    return rows.map((row) => ({
      id: row.id,
      value: row.additionalFields && row.additionalFields.icon,
      additionalFields: row.additionalFields || {},
    }));
  }
  const rows = await strapi.db.query(target.uid).findMany({ select: ['id', target.field] });
  return rows.map((row) => ({ id: row.id, value: row[target.field] }));
}

/**
 * Component rows know nothing of their entry, so walk the `*_cmps` join tables up to the content
 * type row that holds them (components can nest). Returns a lookup `(uid, id) => owner | null`.
 */
async function ownerLookup(strapi) {
  const knex = strapi.db.connection;
  const byTable = new Map();
  for (const [uid, meta] of strapi.db.metadata) byTable.set(meta.tableName, uid);

  const joins = [];
  for (const [table, uid] of byTable) {
    if (await knex.schema.hasTable(`${table}_cmps`)) joins.push({ table: `${table}_cmps`, uid });
  }

  async function parentOf(uid, id) {
    for (const join of joins) {
      const row = await knex(join.table)
        .where({ cmp_id: id, component_type: uid })
        .first('entity_id', 'field');
      if (row) return { uid: join.uid, id: row.entity_id, field: row.field };
    }
    return null;
  }

  return async function owner(uid, id) {
    let current = { uid, id, field: null };
    const trail = [];
    for (let depth = 0; depth < 10 && strapi.components[current.uid]; depth += 1) {
      const parent = await parentOf(current.uid, current.id);
      if (!parent) return { uid: null, trail };
      trail.unshift(parent.field);
      current = parent;
    }
    if (!strapi.contentTypes[current.uid]) return { uid: null, trail };
    const entry = await strapi.db.query(current.uid).findOne({
      where: { id: current.id },
      select: ['id', 'documentId', 'locale', 'publishedAt'],
    });
    return { uid: current.uid, trail, ...(entry || { id: current.id }) };
  };
}

/**
 * Writes the matched names, one transaction per uid. The write goes to the column directly (the
 * table and column come from Strapi's metadata) so each row keeps its `updatedAt`: `db.query`
 * would stamp it, and a draft stamped after its published row shows as "Modified" in the admin.
 */
async function applyUpdates(strapi, target, rows, updates) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const meta = strapi.db.metadata.get(target.uid);
  const attribute = target.kind === 'navigation' ? 'additionalFields' : target.field;
  const column = meta.attributes[attribute].columnName || attribute;
  await strapi.db.transaction(async ({ trx }) => {
    for (const update of updates) {
      const value =
        target.kind === 'navigation'
          ? JSON.stringify({ ...byId.get(update.id).additionalFields, icon: update.name })
          : update.name;
      await trx(meta.tableName)
        .where({ id: update.id })
        .update({ [column]: value });
    }
  });
}

async function run(strapi, options) {
  const { buildLegacyIndex, planMigration } = require(path.join(SHARED, 'legacy.js'));
  const { getManifest, iconNames } = require(path.join(SHARED, 'manifest.js'));
  // Old values came from mynaui SVG folders, so the main list is enough to match them;
  // --check accepts names from both lists.
  const index = buildLegacyIndex(getManifest());
  const owner = await ownerLookup(strapi);

  const fields = [];
  const unmatched = [];
  const offenders = [];
  for (const target of iconTargets(strapi)) {
    const rows = await readRows(strapi, target);
    const label = `${target.uid} ${target.field}`;

    if (options.mode === 'check') {
      for (const row of rows) {
        const { value } = row;
        if (value === null || value === undefined || value === '') continue;
        if (typeof value === 'string' && iconNames.has(value)) continue;
        offenders.push({
          uid: target.uid,
          field: target.field,
          id: row.id,
          value: String(value).slice(0, 80),
        });
      }
      continue;
    }

    const plan = planMigration(rows, index, iconNames);
    fields.push({
      uid: target.uid,
      field: target.field,
      rows: rows.length,
      matched: plan.updates.length,
      unmatched: plan.unmatched.length,
      unchanged: plan.unchanged,
    });
    console.log(
      `${label}: ${rows.length} rows, ${plan.updates.length} matched, ` +
        `${plan.unmatched.length} unmatched, ${plan.unchanged} unchanged`
    );
    const values = new Map(rows.map((row) => [row.id, row.value]));
    for (const item of plan.unmatched) {
      unmatched.push({
        uid: target.uid,
        field: target.field,
        id: item.id,
        entry: await owner(target.uid, item.id),
        value: values.get(item.id),
      });
    }
    if (options.mode === 'write' && plan.updates.length > 0) {
      await applyUpdates(strapi, target, rows, plan.updates);
      console.log(`  wrote ${plan.updates.length}`);
    }
  }

  if (options.mode === 'check') {
    for (const item of offenders)
      console.log(`✗ ${item.uid} ${item.field} #${item.id}: ${item.value}`);
    console.log(
      offenders.length === 0
        ? 'Every stored icon is a name from the icon list.'
        : `${offenders.length} stored values are not icon names.`
    );
    return offenders.length === 0 ? 0 : 1;
  }

  const totals = fields.reduce(
    (sum, field) => ({
      rows: sum.rows + field.rows,
      matched: sum.matched + field.matched,
      unmatched: sum.unmatched + field.unmatched,
      unchanged: sum.unchanged + field.unchanged,
    }),
    { rows: 0, matched: 0, unmatched: 0, unchanged: 0 }
  );
  const toMigrate = totals.matched + totals.unmatched;
  const rate = toMigrate === 0 ? 100 : Math.round((totals.matched / toMigrate) * 1000) / 10;
  console.log(
    `\n${options.mode === 'write' ? 'Wrote' : 'Would write'} ${totals.matched} of ${toMigrate} ` +
      `values to migrate (${rate}%); ${totals.unmatched} unmatched, ${totals.unchanged} unchanged.`
  );

  fs.mkdirSync(path.dirname(path.resolve(options.report)), { recursive: true });
  fs.writeFileSync(
    options.report,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), mode: options.mode, totals, fields, unmatched },
      null,
      2
    )
  );
  console.log(`Report: ${options.report} (${unmatched.length} unmatched)`);
  return 0;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { compileStrapi, createStrapi } = require('@strapi/strapi');
  const appContext = await compileStrapi();
  const strapi = await createStrapi(appContext).load();
  strapi.log.level = 'error';
  try {
    return await run(strapi, options);
  } finally {
    await strapi.destroy();
  }
}

module.exports = { parseArgs };

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof UsageError ? `${error.message}\n${USAGE}` : error);
      process.exit(2);
    }
  );
}
