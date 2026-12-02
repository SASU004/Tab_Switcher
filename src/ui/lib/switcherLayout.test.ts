import { describe, expect, it } from 'vitest';
import {
  SWITCHER_MAX_WIDTH,
  SWITCHER_MIN_CARD_WIDTH,
  computeSwitcherLayout,
} from './switcherLayout';

function layout(tabCount: number, viewportWidth = 1920, viewportHeight = 1080) {
  return computeSwitcherLayout({ tabCount, viewportWidth, viewportHeight });
}

describe('computeSwitcherLayout', () => {
  it('uses one wide card for a single tab', () => {
    const result = layout(1);

    expect(result.columns).toBe(1);
    expect(result.rows).toBe(1);
    expect(result.cardWidth).toBeGreaterThanOrEqual(440);
    expect(result.panelWidth).toBeLessThanOrEqual(SWITCHER_MAX_WIDTH);
  });

  it('shows 1-3 tabs as large cards in a single row', () => {
    expect(layout(2).columns).toBe(2);
    expect(layout(3).columns).toBe(3);
    expect(layout(3).rows).toBe(1);
    expect(layout(3).cardWidth).toBeGreaterThan(layout(9).cardWidth);
  });

  it('balances 4-8 tabs into medium cards', () => {
    const five = layout(5);
    const eight = layout(8);

    expect(five.columns).toBe(3);
    expect(five.rows).toBe(2);
    expect(eight.columns).toBe(4);
    expect(eight.rows).toBe(2);
    expect(eight.cardWidth).toBeLessThan(layout(3).cardWidth);
  });

  it('uses denser multi-row grids for 9-16 tabs', () => {
    const eight = layout(8);
    const nine = layout(9);
    const sixteen = layout(16);

    expect(nine.columns).toBe(5);
    expect(nine.rows).toBe(2);
    expect(sixteen.columns).toBe(6);
    expect(sixteen.rows).toBe(3);
    expect(sixteen.cardWidth).toBeLessThan(eight.cardWidth);
  });

  it('keeps a minimum card size and scrolls for very large lists', () => {
    const dense = layout(100, 1920, 800);

    expect(dense.cardWidth).toBeGreaterThanOrEqual(SWITCHER_MIN_CARD_WIDTH);
    expect(dense.columns).toBeGreaterThanOrEqual(1);
    expect(dense.scrollable).toBe(true);
    expect(dense.rows).toBeGreaterThan(1);
  });

  it('reduces the column count when the viewport narrows', () => {
    const wide = layout(4, 1920, 1080);
    const narrow = layout(4, 640, 1080);

    expect(wide.columns).toBe(4);
    expect(narrow.columns).toBeLessThan(wide.columns);
    expect(narrow.cardWidth).toBeGreaterThanOrEqual(SWITCHER_MIN_CARD_WIDTH);
  });

  it('never exceeds the viewport or the maximum panel width', () => {
    for (const width of [360, 768, 1024, 1440, 1920, 2560]) {
      const result = layout(12, width, 1080);

      expect(result.panelWidth).toBeLessThanOrEqual(Math.min(SWITCHER_MAX_WIDTH, width));
      expect(result.cardWidth).toBeGreaterThanOrEqual(SWITCHER_MIN_CARD_WIDTH);
    }
  });

  it('handles an empty list through the same single-card geometry', () => {
    const result = layout(0);

    expect(result.columns).toBe(1);
    expect(result.rows).toBe(1);
  });
});
