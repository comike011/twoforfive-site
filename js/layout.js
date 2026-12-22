/**
 * Where everything sits, in game pixels counted from the top left. Upright
 * phones get the customers over a griddle three spots across; anything wider
 * than tall gets the app's own 320x180 stage. A game pixel is always a whole
 * number of device pixels.
 */

/** The griddle picture (js/griddle-art.js) is this tall, legs and all. */
export const GRIDDLE_H = 100;
/** Rows from the top of that picture to the middle of each row of spots. */
const SPOT_ROWS = [25, 67];
export const PERSON_W = 32;
export const PERSON_H = 46;
export const SLICE_W = 32;
export const SLICE_H = 25;

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export function makeLayout(cssW, cssH, dpr, { slots, seats }) {
  const upright = cssH > cssW && slots === 6;
  let scale;
  if (upright) {
    // Two CSS pixels each on a 390-point phone. A small phone shows less lot,
    // not smaller sandwiches: a slice is never under 56 CSS pixels.
    scale = Math.max(
      Math.ceil(1.75 * dpr),
      Math.floor(Math.min((cssW * dpr) / 195, (cssH * dpr) / 270)),
    );
  } else {
    scale = Math.max(
      1,
      Math.floor(Math.min((cssW * dpr) / 320, (cssH * dpr) / 180)),
    );
  }
  // Rounded up: the last row and column may run off the edge, never leave a gap.
  const w = Math.ceil((cssW * dpr) / scale);
  const h = Math.ceil((cssH * dpr) / scale);
  const place = upright ? placeUpright(w, h) : placeWide(w, h, slots, seats);
  return { upright, scale, w, h, ...place };
}

function griddleAt(x, y, pitch, columns) {
  const plateW = pitch * columns;
  return {
    griddle: { x, y, w: plateW + 6, h: GRIDDLE_H, plateW, pitch, columns },
    slots: SPOT_ROWS.flatMap((row) =>
      Array.from({ length: columns }, (_, i) => ({
        x: x + 3 + Math.floor(pitch / 2) + pitch * i,
        y: y + row,
      })),
    ),
  };
}

function seatsAt(center, bottom, pitch, count) {
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(center + (i - (count - 1) / 2) * pitch),
    bottom,
    pitch,
  }));
}

function placeUpright(w, h) {
  const pitch = Math.min(64, Math.floor((w - 6) / 3));
  const gear = clamp(Math.floor((h - 160) / 2), 34, 96);
  const bottom = h - gear;
  const g = griddleAt(
    Math.floor((w - pitch * 3 - 6) / 2),
    bottom - GRIDDLE_H,
    pitch,
    3,
  );
  const seatBottom = g.griddle.y + 2;
  const seatPitch = Math.min(46, Math.floor((w - 4) / 4));
  return {
    ...g,
    seats: seatsAt(w / 2, seatBottom, seatPitch, 4),
    ox: 0,
    oy: 0,
    hud: { x: 0, y: 0, w },
    clock: { x: Math.floor(w / 2), y: 21, scale: 2 },
    // The pavilion, 205 pixels into the picture, in the middle.
    lot: { x: Math.floor(w / 2) - 205, y: seatBottom - 94 },
    trash: { x: w - 28, y: bottom + Math.floor((Math.min(gear, 60) - 22) / 2) },
    trashZone: { x: Math.floor(w * 0.62), y: bottom - 3, w: w, h: 400 },
    tank: { x: Math.floor(w / 2) - 10, y: bottom + 5 },
    table: { x: 5, y: bottom + 5 },
    line: null,
    sign: { x: w - 19, y: seatBottom - PERSON_H - 21 },
  };
}

function placeWide(w, h, slots, seats) {
  const ox = Math.floor((w - 320) / 2);
  const oy = Math.floor((h - 180) * 0.6);
  const columns = slots / 2;
  const g = griddleAt(ox + 7 + 32 * (4 - columns), oy + 80, 64, columns);
  return {
    ...g,
    seats: seatsAt(ox + 136, oy + 82, 42, seats),
    ox,
    oy,
    hud: { x: ox, y: oy, w: 320 },
    clock: { x: ox + 160, y: oy + 4, scale: 1 },
    lot: { x: ox - 60, y: oy - 12 },
    trash: { x: ox + 302, y: oy + 156 },
    trashZone: { x: ox + 300, y: oy + 90, w: 500, h: 400 },
    tank: { x: ox + 276, y: oy + 94 },
    table: ox >= 56 ? { x: ox - 56, y: oy + 104 } : null,
    line: [268, 281, 294].map((x) => ({ x: ox + x, bottom: oy + 80 })),
    sign: { x: ox + 299, y: oy + 30 },
  };
}

export function slotAt(layout, x, y) {
  const { pitch } = layout.griddle;
  return layout.slots.findIndex(
    (s) => Math.abs(x - s.x) <= pitch / 2 && Math.abs(y - s.y) <= 21,
  );
}

export function seatAt(layout, x, y) {
  return layout.seats.findIndex(
    (s) =>
      Math.abs(x - s.x) <= s.pitch / 2 &&
      y <= s.bottom + 2 &&
      y >= s.bottom - 62,
  );
}

export function overTrash({ trashZone: t }, x, y) {
  return x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h;
}
