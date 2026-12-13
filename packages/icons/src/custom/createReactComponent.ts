import { createReactComponent as createMynaComponent } from '@mynaui/icons-react';

type IconNode = Parameters<typeof createMynaComponent>[2];

/**
 * `createReactComponent` from mynaui, plus an index `key` on every node that has
 * none. Mynaui renders the nodes as an array of children, so a node without a key
 * makes React log "Each child in a list should have a unique key" the first time
 * the icon renders. A key written in the node wins.
 */
export function createReactComponent(
  iconName: string,
  iconNamePascal: string,
  iconNode: IconNode,
): ReturnType<typeof createMynaComponent> {
  const keyed = iconNode.map(([tag, attrs], index) => [tag, { key: index, ...attrs }] as const);
  return createMynaComponent(iconName, iconNamePascal, keyed as unknown as IconNode);
}
