export interface DesktopIconLayoutConfig {
  isCompact: boolean;
  needsScroll: boolean;
  padTop: number;
  padBottom: number;
  padLeft: number;
  padRight: number;
  cellWidth: number;
  cellHeight: number;
  rowGap: number;
  colGap: number;
  rowsPerCol: number;
  cols: number;
}

export interface DesktopIconPosition {
  index: number;
  row: number;
  col: number;
  x: number;
  y: number;
}

export interface DesktopIconGridLayout extends DesktopIconLayoutConfig {
  positions: DesktopIconPosition[];
}

/**
 * Computes responsive column-major desktop icon grid geometry so icons fill
 * vertical columns top-to-bottom and wrap to subsequent columns without
 * overlapping or overflowing the available workspace bounds.
 */
export function computeDesktopIconGridLayout(
  containerWidth: number,
  containerHeight: number,
  iconCount: number
): DesktopIconGridLayout {
  const width = Math.max(240, Math.floor(containerWidth || 1280));
  const height = Math.max(240, Math.floor(containerHeight || 720));
  const isCompact = width < 640 || height < 540;

  let padTop = isCompact ? 12 : 18;
  let padBottom = isCompact ? 12 : 18;
  let padLeft = isCompact ? 10 : 14;
  let padRight = isCompact ? 10 : 14;
  let cellWidth = isCompact ? 78 : 86;
  let cellHeight = isCompact ? 80 : 84;
  let rowGap = isCompact ? 8 : 10;
  let colGap = isCompact ? 8 : 12;

  const calcCapacity = (
    cw: number,
    ch: number,
    rg: number,
    cg: number,
    pt: number,
    pb: number,
    pl: number,
    pr: number
  ) => {
    const availW = Math.max(cw, width - pl - pr);
    const availH = Math.max(ch, height - pt - pb);
    const maxRows = Math.max(1, Math.floor((availH + rg) / (ch + rg)));
    const maxCols = Math.max(1, Math.floor((availW + cg) / (cw + cg)));
    return { maxRows, maxCols };
  };

  let { maxRows, maxCols } = calcCapacity(
    cellWidth,
    cellHeight,
    rowGap,
    colGap,
    padTop,
    padBottom,
    padLeft,
    padRight
  );

  // If icons would overflow horizontally on tight viewports, tighten spacing first.
  if (iconCount > maxRows * maxCols) {
    padTop = 8;
    padBottom = 8;
    padLeft = 8;
    padRight = 8;
    cellWidth = 74;
    cellHeight = 76;
    rowGap = 4;
    colGap = 6;
    ({ maxRows, maxCols } = calcCapacity(
      cellWidth,
      cellHeight,
      rowGap,
      colGap,
      padTop,
      padBottom,
      padLeft,
      padRight
    ));
  }

  let rowsPerCol = maxRows;
  let needsScroll = false;

  // On extremely short viewports where all icons cannot fit without horizontal
  // overflow, keep columns within maxCols and allow vertical scrolling.
  if (iconCount > maxRows * maxCols) {
    rowsPerCol = Math.max(1, Math.ceil(iconCount / maxCols));
    needsScroll = true;
  }

  const cols = iconCount === 0 ? 0 : Math.ceil(iconCount / rowsPerCol);
  const positions: DesktopIconPosition[] = [];

  for (let i = 0; i < iconCount; i++) {
    const col = Math.floor(i / rowsPerCol);
    const row = i % rowsPerCol;
    positions.push({
      index: i,
      row,
      col,
      x: padLeft + col * (cellWidth + colGap),
      y: padTop + row * (cellHeight + rowGap),
    });
  }

  return {
    isCompact,
    needsScroll,
    padTop,
    padBottom,
    padLeft,
    padRight,
    cellWidth,
    cellHeight,
    rowGap,
    colGap,
    rowsPerCol,
    cols,
    positions,
  };
}

export interface ClampMenuOptions {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
  bottomReserve?: number;
}

/**
 * Clamps a context menu's (x, y) coordinates inside the viewport, flipping
 * left/up when space is constrained and respecting bottom dock/taskbar reserve.
 */
export function clampMenuPosition({
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  margin = 8,
  bottomReserve = 56,
}: ClampMenuOptions): { left: number; top: number; maxHeight: number } {
  const safeMaxBottom = Math.max(margin + 80, viewportHeight - bottomReserve);
  const maxHeight = Math.max(120, safeMaxBottom - margin);
  const effectiveHeight = Math.min(menuHeight, maxHeight);
  const effectiveWidth = Math.min(menuWidth, Math.max(140, viewportWidth - margin * 2));

  let left: number;
  if (x + effectiveWidth <= viewportWidth - margin) {
    left = Math.max(margin, x);
  } else if (x - effectiveWidth >= margin) {
    left = Math.min(x - effectiveWidth, viewportWidth - effectiveWidth - margin);
  } else {
    left = Math.max(margin, viewportWidth - effectiveWidth - margin);
  }

  let top: number;
  if (y + effectiveHeight <= safeMaxBottom) {
    top = Math.max(margin, y);
  } else if (y - effectiveHeight >= margin) {
    top = Math.min(y - effectiveHeight, safeMaxBottom - effectiveHeight);
  } else {
    top = Math.max(margin, safeMaxBottom - effectiveHeight);
  }

  return { left, top, maxHeight };
}
