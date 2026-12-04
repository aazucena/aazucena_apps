/** Converts a kebab-case icon key (`a-arrow-down`) to the PascalCase export name (`AArrowDown`). */
export function kebabToPascal(kebab: string): string {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
