import { describe, expect, it } from "vitest";
import { clampMenuPosition, computeDesktopIconGridLayout } from "./desktopLayout";

describe("computeDesktopIconGridLayout", () => {
  const ICON_COUNT = 17;

  it.each([
    [1920, 1032], // 1080p minus 48px dock
    [1440, 852],  // 900p minus 48px dock
    [1366, 720],  // 768p minus 48px dock
    [1280, 672],  // 720p minus 48px dock
    [1024, 552],  // compact laptop minus 48px dock
    [768, 976],   // tablet portrait minus 48px dock
    [390, 796],   // iPhone 14 minus 48px dock
    [375, 619],   // iPhone SE minus 48px dock
  ])("arranges all icons without overlap or overflow on %dx%d desktop area", (width, height) => {
    const layout = computeDesktopIconGridLayout(width, height, ICON_COUNT);

    expect(layout.positions).toHaveLength(ICON_COUNT);
    expect(layout.needsScroll).toBe(false);

    for (let i = 0; i < layout.positions.length; i++) {
      const a = layout.positions[i];
      // Must stay strictly inside container bounds
      expect(a.x).toBeGreaterThanOrEqual(layout.padLeft);
      expect(a.y).toBeGreaterThanOrEqual(layout.padTop);
      expect(a.x + layout.cellWidth).toBeLessThanOrEqual(width - layout.padRight);
      expect(a.y + layout.cellHeight).toBeLessThanOrEqual(height - layout.padBottom);

      // Must not overlap any other icon cell
      for (let j = i + 1; j < layout.positions.length; j++) {
        const b = layout.positions[j];
        const overlapsX = a.x < b.x + layout.cellWidth && a.x + layout.cellWidth > b.x;
        const overlapsY = a.y < b.y + layout.cellHeight && a.y + layout.cellHeight > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  });

  it("fills vertical columns top-to-bottom before wrapping to the next column", () => {
    const layout = computeDesktopIconGridLayout(1280, 672, ICON_COUNT);
    expect(layout.positions[0].col).toBe(0);
    expect(layout.positions[0].row).toBe(0);
    expect(layout.positions[1].col).toBe(0);
    expect(layout.positions[1].row).toBe(1);

    const firstCol1 = layout.positions.find((p) => p.col === 1);
    expect(firstCol1).toBeDefined();
    expect(firstCol1!.index).toBe(layout.rowsPerCol);
    expect(firstCol1!.row).toBe(0);
  });

  it("prevents horizontal overflow on extreme tiny viewports by enabling vertical scroll", () => {
    const layout = computeDesktopIconGridLayout(280, 260, ICON_COUNT);
    expect(layout.positions).toHaveLength(ICON_COUNT);
    expect(layout.needsScroll).toBe(true);
    for (const pos of layout.positions) {
      expect(pos.x + layout.cellWidth).toBeLessThanOrEqual(280 - layout.padRight);
    }
  });
});

describe("clampMenuPosition", () => {
  it("keeps menu inside normal coordinates", () => {
    const res = clampMenuPosition({
      x: 200,
      y: 150,
      menuWidth: 230,
      menuHeight: 360,
      viewportWidth: 1280,
      viewportHeight: 720,
    });
    expect(res.left).toBe(200);
    expect(res.top).toBe(150);
  });

  it("flips left and up when opened near bottom-right corner above taskbar", () => {
    const res = clampMenuPosition({
      x: 1260,
      y: 650,
      menuWidth: 230,
      menuHeight: 360,
      viewportWidth: 1280,
      viewportHeight: 720,
      bottomReserve: 56,
    });
    expect(res.left).toBe(1260 - 230);
    expect(res.top).toBe(650 - 360);
    expect(res.left + 230).toBeLessThanOrEqual(1280 - 8);
    expect(res.top + 360).toBeLessThanOrEqual(720 - 56);

    const belowTaskbar = clampMenuPosition({
      x: 1278,
      y: 700,
      menuWidth: 230,
      menuHeight: 360,
      viewportWidth: 1280,
      viewportHeight: 720,
      bottomReserve: 56,
    });
    expect(belowTaskbar.left + 230).toBeLessThanOrEqual(1280 - 8);
    expect(belowTaskbar.top + 360).toBeLessThanOrEqual(720 - 56);
  });

  it("clamps cleanly on very short viewports without clipping past taskbar", () => {
    const res = clampMenuPosition({
      x: 100,
      y: 300,
      menuWidth: 230,
      menuHeight: 500,
      viewportWidth: 390,
      viewportHeight: 420,
      bottomReserve: 56,
    });
    expect(res.left).toBeGreaterThanOrEqual(8);
    expect(res.top).toBeGreaterThanOrEqual(8);
    expect(res.maxHeight).toBe(420 - 56 - 8);
  });
});
