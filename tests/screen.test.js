// The layout on real screen sizes, the griddle's drawing, and one finger's gestures.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { makeLayout, PERSON_H, PERSON_W } from "../js/layout.js";
import { griddlePixels } from "../js/griddle-art.js";
import { Hands, LIFT } from "../js/hands.js";
import { Night, TICK } from "../js/rules/night.js";
import { Rng } from "../js/rules/rng.js";

const read = (name) =>
  readFileSync(new URL(`../assets/${name}`, import.meta.url));
const game = JSON.parse(read("game.json"));
const phone = { slots: 6, seats: 4 };

const uprights = [
  ["iPhone SE, Safari's bars showing", 375, 553, 2],
  ["iPhone mini", 375, 629, 3],
  ["6.1-inch iPhone", 390, 664, 3],
  ["6.3-inch iPhone", 402, 681, 3],
  ["largest iPhone", 440, 763, 3],
  ["a short in-app browser", 390, 520, 3],
  ["a common Android", 412, 732, 2.625],
  ["a narrow Android", 360, 640, 3],
];

for (const [name, w, h, dpr] of uprights) {
  test(`upright fits: ${name}`, () => {
    const l = makeLayout(w, h, dpr, phone);
    assert.ok(l.upright);
    assert.ok(Number.isInteger(l.scale));
    assert.ok((32 * l.scale) / dpr >= 56, "a sandwich is at least 56 wide");
    const { griddle: g, seats, trash, clock } = l;
    assert.ok(g.x >= 0 && g.x + g.w <= l.w, "the griddle fits across");
    assert.ok(g.y + g.h <= l.h, "the griddle fits down");
    assert.ok(seats[0].x - PERSON_W / 2 >= 0);
    assert.ok(seats[3].x + PERSON_W / 2 <= l.w);
    assert.ok(seats[1].x - seats[0].x >= PERSON_W, "customers don't overlap");
    const bubbleTop = seats[0].bottom - PERSON_H - 10;
    assert.ok(clock.y >= 15, "the clock clears the top bar");
    assert.ok(clock.y + 7 * clock.scale <= bubbleTop, "and the order bubbles");
    assert.ok(trash.y >= g.y + g.h, "the trash is below the griddle");
    assert.ok(trash.y + 22 <= l.h && trash.x + 16 <= l.w);
  });
}

test("wider than tall gets the app's stage", () => {
  const desk = makeLayout(1280, 620, 2, { slots: 8, seats: 6 });
  assert.ok(!desk.upright);
  assert.equal(desk.slots.length, 8);
  assert.equal(desk.slots[0].x - desk.ox, 42);
  assert.equal(180 - (desk.slots[0].y - desk.oy), 75);
  assert.deepEqual(
    desk.seats.map((s) => s.x - desk.ox),
    [31, 73, 115, 157, 199, 241],
  );
});

test("a phone turned sideways keeps its six spots and four seats", () => {
  const l = makeLayout(844, 340, 3, phone);
  assert.ok(!l.upright);
  assert.equal(l.slots.length, 6);
  assert.equal(l.seats.length, 4);
  assert.ok(l.griddle.y + l.griddle.h <= l.h);
});

/** An 8-bit RGBA PNG's pixels, which is what the exporter writes. */
function decode(png) {
  const width = png.readUInt32BE(16);
  const channels = { 2: 3, 6: 4 }[png[25]];
  const data = [];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      data.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = Buffer.alloc((raw.length / (stride + 1)) * stride);
  for (let y = 0; y * (stride + 1) < raw.length; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[y * stride + i - channels] : 0;
      const b = y ? out[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [a, b, c].map((v) => Math.abs(p - v));
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      const add = [0, a, b, (a + b) >> 1, paeth][filter];
      out[y * stride + i] = raw[y * (stride + 1) + 1 + i] + add;
    }
  }
  return (x, y) => {
    const i = y * stride + x * channels;
    if (channels === 4 && out[i + 3] === 0) return null;
    return `#${out.toString("hex", i, i + 3)}`;
  };
}

test("the griddle is the app's, pixel for pixel", (t) => {
  if (!existsSync(new URL("../assets/sprites.json", import.meta.url)))
    return t.skip("sprites not exported yet");
  const [x0, y0, w, h] = JSON.parse(read("sprites.json")).sprites.griddle;
  const app = decode(read("sprites.png"));
  const ours = griddlePixels(256, 64, 4);
  assert.equal(ours.length, w * h);
  let wrong = 0;
  ours.forEach((name, i) => {
    const color = name && game.colors[name];
    if (color !== app(x0 + (i % w), y0 + Math.floor(i / w))) wrong += 1;
  });
  assert.equal(wrong, 0);
});

const setup = {
  sellSec: 90,
  lastOrdersSec: 12,
  ...phone,
  ticket: 20,
  crowd: {
    perMin: [0, 0],
    pairShare: [0, 0],
    patienceSec: 500,
    taperSec: 25,
    lastCallSec: 15,
  },
};
function hands() {
  const night = new Night(game, setup, new Rng(3));
  const layout = makeLayout(390, 664, 3, phone);
  const told = [];
  const h = new Hands(night, layout, (e) => told.push(e.type));
  const wait = (sec) => {
    for (let i = 0; i < Math.round(sec * 60); i++) night.step(TICK);
  };
  return { night, layout, told, h, wait, at: (slot) => layout.slots[slot] };
}
const cook = ({ h, wait, at }, slot) => {
  h.down(1, at(slot).x, at(slot).y);
  wait(0.7);
  h.up(1, at(slot).x, at(slot).y);
};

test("hold, tap and drag to a customer", () => {
  const t = hands();
  cook(t, 0);
  assert.ok(t.night.griddle.slots[0]);
  const { x, y } = t.at(0);
  t.h.down(1, x, y);
  t.h.move(1, x + 3, y + 2);
  t.h.up(1, x + 3, y + 2);
  assert.ok(t.night.griddle.slots[0].firstSide, "a wobbly tap still flips");
  const seat = t.night.queue.seats.findIndex(Boolean);
  const person = t.layout.seats[seat];
  t.h.down(1, x, y);
  t.h.move(1, x, y - 20);
  assert.equal(t.h.dragging, 0);
  t.h.up(1, person.x, person.bottom - 20 + LIFT);
  assert.deepEqual(t.told, ["hold", "flip", "serve"]);
});

test("sliding off a spot lets go of it", () => {
  const t = hands();
  t.h.down(1, t.at(0).x, t.at(0).y);
  t.h.move(1, t.at(1).x, t.at(1).y);
  t.wait(1);
  assert.equal(t.night.griddle.slots[0], null);
  assert.equal(t.night.griddle.slots[1], null);
});

test("a second finger is ignored", () => {
  const t = hands();
  t.h.down(1, t.at(0).x, t.at(0).y);
  t.h.down(2, t.at(1).x, t.at(1).y);
  t.h.up(2, t.at(1).x, t.at(1).y);
  t.wait(0.7);
  assert.ok(t.night.griddle.slots[0], "the first finger's hold went on");
  assert.equal(t.night.griddle.slots[1], null);
});

test("the trash, another spot, and nowhere", () => {
  const t = hands();
  cook(t, 0);
  const drag = (from, x, y) => {
    t.h.down(1, t.at(from).x, t.at(from).y);
    t.h.move(1, t.at(from).x + 9, t.at(from).y);
    t.h.up(1, x, y);
  };
  drag(0, 2, t.layout.griddle.y + 100 + 60);
  assert.ok(t.night.griddle.slots[0], "dropped on nothing, it stays put");
  drag(0, t.at(4).x, t.at(4).y + LIFT);
  assert.ok(t.night.griddle.slots[4]);
  drag(4, t.layout.trash.x + 8, t.layout.trash.y + 10);
  assert.ok(t.night.griddle.slots.every((s) => !s));
});

test("a cancelled touch leaves everything where it was", () => {
  const t = hands();
  cook(t, 2);
  t.h.down(1, t.at(2).x, t.at(2).y);
  t.h.move(1, t.at(2).x, t.at(2).y - 30);
  t.h.cancel();
  assert.ok(t.night.griddle.slots[2]);
  assert.equal(t.h.dragging, null);
});
