/**
 * Adaptive geometry for the task-switcher panel.
 *
 * The overlay is injected into arbitrary pages, so card sizes cannot be fixed
 * in Tailwind classes: they depend on the live viewport (including browser
 * zoom) and on how many tabs are open. This module is pure so the layout rules
 * can be tested without a browser.
 */

export const SWITCHER_GAP = 16;
/** Panel inner padding. */
export const SWITCHER_PANEL_PADDING = 24;
/** Extra room around the card rail for selection glow and scale. */
export const SWITCHER_RAIL_PADDING = 12;
/**
 * Extra paint room outside the rail's scroll viewport. The selected card's
 * glow is wider than the rail padding, so the scroll container is expanded
 * into the panel padding with matching padding; card positions stay identical.
 */
export const SWITCHER_GLOW_GUTTER = 20;
export const SWITCHER_VIEWPORT_MARGIN = 24;
export const SWITCHER_MAX_WIDTH = 1600;
export const SWITCHER_MIN_CARD_WIDTH = 148;
/** Preview cards use a 16:10 preview area above a fixed title strip. */
export const SWITCHER_PREVIEW_ASPECT = 16 / 10;
export const SWITCHER_TITLE_HEIGHT = 54;

export interface SwitcherLayoutInput {
  tabCount: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface SwitcherLayout {
  /** Grid columns in the card rail. */
  columns: number;
  /** Rows needed for the current tab count and column count. */
  rows: number;
  /** Width of every card, in CSS pixels. */
  cardWidth: number;
  gap: number;
  /** Outer panel width, including padding and the rail gutter. */
  panelWidth: number;
  panelMaxHeight: number;
  /** True when the rail needs vertical scrolling to show every row. */
  scrollable: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Upper bound on columns before width fitting. Few tabs get wide cards;
 * denser lists get progressively more columns, then wrap into rows.
 */
function preferredColumnCap(count: number): number {
  if (count <= 3) {
    return Math.max(1, count);
  }
  if (count <= 8) {
    return 4;
  }
  if (count <= 16) {
    return 6;
  }
  return 8;
}

/** Card size the range is designed around, before width fitting. */
function preferredCardWidth(count: number): number {
  if (count <= 3) {
    return 480;
  }
  if (count <= 8) {
    return 380;
  }
  if (count <= 16) {
    return 280;
  }
  return 190;
}

export function computeSwitcherLayout({
  tabCount,
  viewportWidth,
  viewportHeight,
}: SwitcherLayoutInput): SwitcherLayout {
  const width = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 0;
  const height = Number.isFinite(viewportHeight) ? Math.max(0, viewportHeight) : 0;
  const count = Math.max(1, Math.floor(tabCount));

  // Use ~94% of the viewport, but never grow past a comfortable desktop width.
  const panelMaxWidth = Math.min(SWITCHER_MAX_WIDTH, Math.max(280, width * 0.94));
  const railMaxWidth = Math.max(
    SWITCHER_MIN_CARD_WIDTH,
    panelMaxWidth - (SWITCHER_PANEL_PADDING + SWITCHER_RAIL_PADDING) * 2,
  );

  const fitColumns = Math.max(
    1,
    Math.min(
      8,
      Math.floor(
        (railMaxWidth + SWITCHER_GAP) / (SWITCHER_MIN_CARD_WIDTH + SWITCHER_GAP),
      ),
    ),
  );

  let columns: number;
  if (count <= 16) {
    columns = Math.max(1, Math.min(count, preferredColumnCap(count), fitColumns));

    // Balance wrapped rows (for example 5 tabs become 3 + 2 rather than 4 + 1)
    // while never increasing the column count beyond what fits.
    const rowsBeforeBalance = Math.ceil(count / columns);
    if (rowsBeforeBalance > 1) {
      columns = Math.max(1, Math.min(columns, Math.ceil(count / rowsBeforeBalance)));
    }
  } else {
    // Dense lists keep as many columns as fit so scrolling is a last resort.
    columns = fitColumns;
  }

  const rows = Math.ceil(count / columns);
  const availableWidth = railMaxWidth - SWITCHER_GAP * (columns - 1);
  const cardWidth = clamp(
    Math.min(preferredCardWidth(count), availableWidth / columns),
    SWITCHER_MIN_CARD_WIDTH,
    560,
  );

  const contentWidth = cardWidth * columns + SWITCHER_GAP * (columns - 1);
  const panelWidth = clamp(
    contentWidth + (SWITCHER_PANEL_PADDING + SWITCHER_RAIL_PADDING) * 2,
    280,
    panelMaxWidth,
  );

  const panelMaxHeight = Math.max(240, height - SWITCHER_VIEWPORT_MARGIN * 2);
  const cardHeight = cardWidth / SWITCHER_PREVIEW_ASPECT + SWITCHER_TITLE_HEIGHT;
  const contentHeight =
    rows * cardHeight +
    Math.max(0, rows - 1) * SWITCHER_GAP +
    (SWITCHER_PANEL_PADDING + SWITCHER_RAIL_PADDING) * 2;

  return {
    columns,
    rows,
    cardWidth: Math.round(cardWidth),
    gap: SWITCHER_GAP,
    panelWidth: Math.round(panelWidth),
    panelMaxHeight: Math.round(panelMaxHeight),
    scrollable: contentHeight > panelMaxHeight,
  };
}
