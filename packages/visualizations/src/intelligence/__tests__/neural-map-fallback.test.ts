import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NEURAL_MAP_FALLBACK_NODES } from '@aazucena/constants';
import { describe, expect, it } from 'vitest';

const brain = readFileSync(
  resolve(__dirname, '../../../../../services/intel-engine/app/core/brain.py'),
  'utf8',
);
const liveNodes = [...brain.matchAll(/workflow\.add_node\("([a-z_]+)"/g)].map((m) => m[1]);

/**
 * Graph nodes the fallback map leaves out on purpose. The map draws the main path as one
 * chain, so a side branch would show up as a step after the answer. `streak_reply` runs
 * instead of the search and the answer when a visitor sends only emojis (owner, 2026-12-14).
 * Drawing branches is a backlog item with `/api/brain/schema`.
 */
const SIDE_BRANCHES = ['streak_reply'];

describe('NeuralMap fallback', () => {
  it('lists the same main-path nodes, in order, as the intel-engine graph', () => {
    expect(liveNodes.length).toBeGreaterThan(0);
    const mainPath = liveNodes.filter((id) => !SIDE_BRANCHES.includes(id));
    expect(NEURAL_MAP_FALLBACK_NODES.map((node) => node.id)).toEqual(mainPath);
  });

  it('names only side branches that exist in the graph', () => {
    for (const id of SIDE_BRANCHES) expect(liveNodes).toContain(id);
  });
});
