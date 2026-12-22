/**
 * The griddle, drawn pixel by pixel with the app's own rules (GriddleArt.body
 * in GriddleViews.swift), so it can be as wide as the screen has room for. A
 * test holds the app-sized one to the app's exported picture.
 */
const TOP = 99;
const PLATE = { x: 10, y0: 12, y1: 96 };

/** A fixed roll per pixel, 0 to 1, so the wear looks random but never changes. */
function noise(x, y, salt) {
  let h =
    Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(salt, 83492791);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Palette names row by row from the top left, null where it's clear:
 * plateW + 6 wide and 100 tall.
 */
export function griddlePixels(plateW, pitch, columns) {
  const px0 = PLATE.x;
  const px1 = px0 + plateW - 1;
  const { y0: py0, y1: py1 } = PLATE;
  const x0 = px0 - 3;
  const x1 = px1 + 3;
  const spots = [74, 32].flatMap((y) =>
    Array.from({ length: columns }, (_, i) => ({
      x: px0 + Math.floor(pitch / 2) + pitch * i,
      y,
    })),
  );
  // Whole 16-pixel blocks of cooking surface; crumbs stay out of the others.
  const innerX0 = Math.ceil(px0 / 16) * 16;
  const innerX1 = Math.floor((px1 + 1) / 16) * 16;
  const inner = (x, y) => x >= innerX0 && x < innerX1 && y >= 16 && y < 96;

  const colorAt = (x, y) => {
    if (x >= px0 && x <= px1 && y >= py0 && y <= py1) {
      if (y === py1) return "SS_L";
      const e = Math.min(x - px0, px1 - x, y - py0, py1 - y);
      if (inner(x, y) && noise(x, y, 2) < (e < 12 ? 0.02 : 0.004))
        return "CRUMB";
      const even = (x + y) % 2 === 0;
      if (e < 3) return "SS";
      if (e < 6) return even ? "SS" : "SEASON";
      let near = 0;
      for (const s of spots) {
        const dx = (x - s.x) / 24;
        const dy = (y - s.y) / 16;
        near = Math.max(near, 1 - (dx * dx + dy * dy));
      }
      if (near > 0.55) return "SEASON_D";
      if (near > 0.35) return even ? "SEASON_D" : "SEASON";
      return "SEASON";
    }
    if (y >= py0 - 4 && y <= TOP) {
      if (x === x0 || x === x1 || y === TOP || y === py0 - 4) return "K";
      if (y === TOP - 1) return "TANKW";
      if (y < py0 && x >= px0 && x <= px1)
        return y === py0 - 2 && noise(x, y, 7) < 0.25 ? "SEASON" : "K";
      return "TANK_D";
    }
    const leg = (x > x0 && x <= x0 + 2) || (x < x1 && x >= x1 - 2);
    return leg ? "TANK_D" : null;
  };

  const out = [];
  for (let y = TOP; y >= 0; y--)
    for (let x = x0; x <= x1; x++) out.push(colorAt(x, y));
  return out;
}

/** The burner's flames as [x, y, color], from the griddle picture's top left. */
export function flamePixels(plateW, frame) {
  const out = [];
  const ripple = [0, 1, 0, -1];
  for (let x = 3; x < plateW + 3; x++) out.push([x, TOP - 1, "BURNER"]);
  for (let i = 0, x = 6; x < plateW + 1; i++, x += 8) {
    const height = 5 + ripple[(i + frame) % 4];
    for (let row = 0; row < height; row++) {
      const y = TOP - 2 - row;
      if (row === height - 1) out.push([x, y, "CHZ_L"]);
      else {
        const side = row === 0 ? "FL_B" : "TD_ORANGE";
        out.push([x - 1, y, side], [x + 1, y, side]);
        out.push([x, y, row === 0 ? "FL_B" : "ORANGE"]);
      }
    }
  }
  return out;
}
