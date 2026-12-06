import { describe, expect, it } from 'vitest';
import { heatmapCellSize, heatmapHeight } from '../useHeatmap';

describe('heatmap size', () => {
  it('caps at the max cell size when width allows more', () => {
    expect(heatmapCellSize(1200, 5)).toBe(35);
  });

  it('maxHeight bounds the cell size', () => {
    expect(heatmapCellSize(1200, 5, 200)).toBe((200 - 120) / 12);
    expect(heatmapHeight(heatmapCellSize(1200, 5, 200))).toBe(200);
  });

  it('width wins when it is the smaller bound', () => {
    expect(heatmapCellSize(300, 10)).toBe((300 - 120) / 10);
  });

  it('never goes below 4', () => {
    expect(heatmapCellSize(1200, 5, 100)).toBe(4);
  });
});
