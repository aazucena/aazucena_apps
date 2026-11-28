/**
 * The path of a URL: origin, query and fragment removed, trailing slash removed
 * except for the root. The journeys route applies the same rule in SQL
 * (`path()` of the url, trailing slash trimmed) to join `analytics.content`.
 * An empty url has no path and returns '' (the SQL yields NULL), so it never
 * matches a content row.
 */
export function normalizeUrlPath(url: string): string {
  if (url === '') return '';
  let path: string;
  try {
    path = new URL(url, 'http://placeholder.invalid').pathname;
  } catch {
    path = url.split(/[?#]/)[0] ?? '';
  }
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}
