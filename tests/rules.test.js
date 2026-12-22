// The rules, held to the same cases as the app's own tests (GriddleTests,
// CustomerQueueTests and PricingTests in the two-for-five repo).
import test from "node:test";
import assert from "node:assert/strict";
import { Rng } from "../js/rules/rng.js";
import { Griddle } from "../js/rules/griddle.js";
import { CustomerQueue } from "../js/rules/queue.js";
import { bill } from "../js/rules/pricing.js";
import { Night, TICK } from "../js/rules/night.js";

const griddleRules = {
  slots: 8,
  assembleHoldSec: 1,
  sideStagesSec: { almost: 9, perfect: 12, overdone: 14.5, burnt: 18 },
  stageShiftSec: 0,
};
const run = (thing, seconds, ...args) => {
  const out = [];
  for (let i = 0; i < Math.round(seconds * 60); i++)
    out.push(...(thing.step(TICK, ...args) ?? []));
  return out;
};
const newGriddle = (rules = griddleRules) => new Griddle(rules, new Rng(1));
const withSandwich = (slot = 0) => {
  const g = newGriddle();
  g.beginAssemble(slot);
  run(g, 1);
  return g;
};

test("stages follow the table", () => {
  const g = newGriddle();
  const at = (sideSec, shiftSec = 0) => g.stage({ sideSec, shiftSec });
  assert.equal(at(0), "cooking");
  assert.equal(at(8.99), "cooking");
  assert.equal(at(9), "almost");
  assert.equal(at(12), "flipNow");
  assert.equal(at(14.49), "flipNow");
  assert.equal(at(14.5), "overdone");
  assert.equal(at(18), "burnt");
  assert.equal(at(13.9, 2), "almost");
  assert.equal(at(16.49, 2), "flipNow");
  assert.equal(at(12.5, -2), "overdone");
});

test("holding fills the gauge, then places a sandwich", () => {
  const g = newGriddle();
  assert.ok(g.beginAssemble(3));
  run(g, 0.5);
  assert.equal(g.slots[3], null);
  assert.ok(Math.abs(g.assembleProgress(3) - 0.5) < 0.02);
  run(g, 0.5);
  assert.equal(g.slots[3].sideSec, 0);
  assert.equal(g.assembling, null);
});

test("letting go early does nothing", () => {
  const g = newGriddle();
  g.beginAssemble(0);
  run(g, 0.9);
  g.cancelAssemble();
  run(g, 1);
  assert.equal(g.slots[0], null);
});

test("no assembling on a taken spot, or two at once", () => {
  const g = withSandwich(0);
  assert.ok(!g.beginAssemble(0));
  assert.ok(g.beginAssemble(1));
  assert.ok(!g.beginAssemble(2));
  assert.ok(!g.flip(0), "no flipping while holding");
  assert.equal(g.serve(0), null, "no serving while holding");
});

test("golden on both sides is perfect", () => {
  const g = withSandwich();
  run(g, 13);
  assert.ok(g.flip(0));
  assert.equal(g.slots[0].firstSide, "golden");
  assert.equal(g.slots[0].sideSec, 0);
  assert.ok(!g.flip(0), "only one flip");
  run(g, 13);
  assert.equal(g.serve(0), "perfect");
  assert.equal(g.slots[0], null);
});

test("pale, brown, black and unflipped sandwiches", () => {
  const cook = (first, second) => {
    const g = withSandwich();
    run(g, first);
    if (second !== undefined) {
      g.flip(0);
      run(g, second);
    }
    return g.serve(0);
  };
  assert.equal(cook(2, 13), "noPay");
  assert.equal(cook(15, 13), "noTip");
  assert.equal(cook(13, 15), "noTip");
  assert.equal(cook(13, 19), "noPay");
  assert.equal(cook(13), "noPay");
});

test("moving keeps it cooking, and two sandwiches swap", () => {
  const g = withSandwich(0);
  run(g, 4);
  const first = g.slots[0];
  assert.ok(g.move(0, 5));
  assert.equal(g.slots[0], null);
  assert.equal(g.slots[5], first);
  g.beginAssemble(2);
  run(g, 1);
  const other = g.slots[2];
  assert.ok(g.move(5, 2));
  assert.ok(g.slots[2] === first && g.slots[5] === other);
  assert.ok(!g.move(0, 1) && !g.move(2, 2));
});

test("the trash and doors clear the griddle", () => {
  const g = withSandwich(0);
  assert.ok(g.discard(0));
  assert.ok(!g.discard(0));
  g.beginAssemble(1);
  run(g, 1);
  g.beginAssemble(2);
  assert.equal(g.clearAll(), 1);
  assert.ok(g.slots.every((s) => s === null) && g.assembling === null);
});

test("each side rolls its own shift, within range", () => {
  const g = newGriddle({ ...griddleRules, stageShiftSec: 2 });
  const shifts = [];
  for (let slot = 0; slot < 8; slot++) {
    g.beginAssemble(slot);
    run(g, 1);
    shifts.push(g.slots[slot].shiftSec);
    g.flip(slot);
    shifts.push(g.slots[slot].shiftSec);
  }
  assert.ok(shifts.every((s) => Math.abs(s) <= 2));
  assert.equal(new Set(shifts).size, shifts.length);
});

const queueRules = {
  tableSeats: 6,
  queuePatienceRate: 0.5,
  moodShares: { neutral: 0.75, annoyed: 0.5, fedUp: 0.25 },
  fairPatience: 1.25,
};
const crowd = (perMin, pairShare = 0, patienceSec = 30) => ({
  perMin,
  pairShare,
  patienceSec,
});
const newQueue = (seed) => new CustomerQueue(queueRules, new Rng(seed));
const seated = (q) => q.seats.filter(Boolean);

test("arrivals average out to the rate", () => {
  const q = newQueue(7);
  run(q, 600, crowd(12, 0, 10_000));
  const total = seated(q).length + q.line.length;
  assert.ok(total >= 95 && total <= 145, `${total}`);
});

test("a building crowd arrives", () => {
  const q = newQueue(11);
  for (let t = 0; t < 3600; t++)
    q.step(TICK, crowd(30 * Math.min(1, t / 1200), 0, 10_000));
  const total = seated(q).length + q.line.length;
  assert.ok(total >= 15 && total <= 35, `${total}`);
});

test("the table fills before the line, and nobody comes without a crowd", () => {
  const q = newQueue(2);
  run(q, 120, crowd(30, 0, 10_000));
  assert.equal(seated(q).length, 6);
  assert.ok(q.line.length > 0);
  const empty = newQueue(1);
  run(empty, 60, null);
  assert.ok(empty.isEmpty);
});

test("impatient customers walk off", () => {
  const q = newQueue(4);
  run(q, 3, crowd(120, 0, 5));
  assert.ok(run(q, 6, null).length > 0);
  assert.equal(seated(q).length, 0);
});

test("the line waits at half speed, and the table is a fresh start", () => {
  const q = newQueue(5);
  run(q, 0.5, crowd(1200));
  const front = q.line[0];
  run(q, 10, null);
  assert.ok(Math.abs(front.patienceLeft - 25) < 0.5);
  const seat = q.seats.findIndex(Boolean);
  q.handOff(seat, "perfect");
  const sat = seated(q).find((c) => c.id === front.id);
  assert.equal(sat.patienceLeft, sat.patienceSec);
  assert.equal(q.mood(sat), "happy");
});

test("moods follow patience", () => {
  const q = newQueue(1);
  const mood = (patienceLeft) => q.mood({ patienceSec: 20, patienceLeft });
  assert.deepEqual([20, 14, 9, 4].map(mood), [
    "happy",
    "neutral",
    "annoyed",
    "fedUp",
  ]);
});

test("an x2 order needs two hand-offs", () => {
  const q = newQueue(6);
  run(q, 30, crowd(6, 1, 10_000));
  const seat = q.seats.findIndex(Boolean);
  assert.equal(q.seats[seat].ordered, 2);
  assert.deepEqual(q.handOff(seat, "perfect"), { waiting: true });
  assert.equal(q.seats[seat].wants, 1);
  assert.deepEqual(q.handOff(seat, "noTip"), { done: ["perfect", "noTip"] });
  assert.equal(newQueue(1).handOff(0, "perfect"), null);
});

test("the same seed makes the same crowd", () => {
  const make = () => {
    const q = newQueue(9);
    run(q, 90, crowd(12, 0.3));
    return { seats: q.seats, line: q.line };
  };
  assert.deepEqual(make(), make());
});

test("$3 for one, two for five, a tip for each perfect one", () => {
  const prices = { single: 3, pair: 5, avgTipPerfect: 1 };
  const cases = [
    [["perfect"], 4],
    [["noTip"], 3],
    [["noPay"], 0],
    [["perfect", "perfect"], 7],
    [["perfect", "noTip"], 6],
    [["noTip", "noTip"], 5],
    [["perfect", "noPay"], 4],
    [["noPay", "noPay"], 0],
  ];
  for (const [sandwiches, dollars] of cases)
    assert.equal(bill(sandwiches, prices), dollars, sandwiches.join());
});

const setup = {
  sellSec: 90,
  lastOrdersSec: 12,
  slots: 6,
  seats: 4,
  ticket: 20,
  crowd: {
    perMin: [10, 20],
    pairShare: [0, 0.4],
    patienceSec: 45,
    taperSec: 25,
    lastCallSec: 15,
  },
};
const game = {
  griddle: {
    assembleHoldSec: 0.6,
    sideStagesSec: { almost: 6.5, perfect: 9, overdone: 11.5, burnt: 15 },
    stageShiftSec: 0,
  },
  prices: { single: 3, pair: 5, avgTipPerfect: 2 },
  customers: { ...queueRules, serveSec: 2 },
};
const newNight = (over = {}) =>
  new Night(game, { ...setup, ...over }, new Rng(3));

test("the clock waits for the first sandwich, with someone already at the table", () => {
  const n = newNight();
  assert.equal(seated(n.queue).length, 1);
  run(n, 30);
  assert.equal(n.secToDoors, 90);
  assert.equal(n.queue.mood(seated(n.queue)[0]), "happy");
  n.griddle.beginAssemble(0);
  run(n, 1.6);
  assert.ok(n.started);
  assert.ok(Math.abs(n.secToDoors - 89) < 0.05, `${n.secToDoors}`);
});

test("a served sandwich pays when the order's complete", () => {
  const n = newNight();
  n.griddle.beginAssemble(0);
  run(n, 0.7);
  run(n, 10);
  n.griddle.flip(0);
  run(n, 10);
  const seat = n.queue.seats.findIndex((c) => c?.ordered === 1);
  assert.deepEqual(n.serve(0, seat), { result: "perfect", paid: 5 });
  assert.equal(n.cash, 5);
  assert.equal(n.serve(0, seat), null, "nothing left to serve");
});

test("doors clears the griddle and the table, and the ticket is paid", () => {
  const play = (cash) => {
    const n = newNight();
    n.griddle.beginAssemble(0);
    run(n, 1);
    n.cash = cash;
    const events = run(n, 103);
    const doors = events.filter((e) => e.type === "doors");
    assert.equal(doors.length, 1);
    assert.ok(n.over && n.queue.isEmpty);
    assert.ok(n.griddle.slots.every((s) => s === null));
    return n;
  };
  const exact = play(20);
  assert.ok(exact.madeIt, "exactly enough gets you in");
  assert.equal(exact.cash, 0);
  const short = play(19);
  assert.ok(!short.madeIt);
  assert.equal(short.shortBy, 1);
  assert.equal(short.cash, 19);
});

test("last orders: doors waits for people at the table, but not for long", () => {
  const n = newNight({
    crowd: { ...setup.crowd, perMin: [0, 0], patienceSec: 500 },
  });
  n.griddle.beginAssemble(0);
  run(n, 0.7);
  run(n, 95);
  assert.ok(!n.over && n.isLastOrders);
  run(n, 8);
  assert.ok(n.over);
});
