import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NEURAL_MAP_FALLBACK_NODES } from '@aazucena/constants';
import { describe, expect, it } from 'vitest';

const brain = readFileSync(
  resolve(__dirname, '../../../../../services/intel-engine/app/core/brain.py'),
  'utf8',
);
const liveNodes = [...brain.matchAll(/workflow\.add_node\("([a-z_]+)"/g)].map((m) => m[1]);

describe('NeuralMap fallback', () => {
  it('lists the same nodes, in order, as the intel-engine graph', () => {
    expect(liveNodes.length).toBeGreaterThan(0);
    expect(NEURAL_MAP_FALLBACK_NODES.map((node) => node.id)).toEqual(liveNodes);
  });
});
