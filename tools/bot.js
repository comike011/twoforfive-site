// How often two kinds of player make doors, playing the real rules:
//   node tools/bot.js [nights]
// The careful one is a first-timer paying attention: 70% of sides golden. The
// burner turns half their sandwiches black. The goal: about 80% and about 20%.
import { readFileSync } from "node:fs";
import { Night, TICK } from "../js/rules/night.js";
import { Rng } from "../js/rules/rng.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const game = read("assets/game.json");
const demo = read("demo.json");

const PLAYERS = {
  careful: { golden: 0.7, burns: 0, reactionSec: 0.9 },
  burner: { golden: 0.7, burns: 0.5, reactionSec: 0.9 },
};

/**
 * When this player acts on a side, by its cooking time. The misses are the
 * app bot's mix: a fifth early, the rest late.
 */
function plan(player, burning, rng) {
  const s = game.griddle.sideStagesSec;
  if (burning) return s.burnt + 0.5;
  const roll = rng.next();
  if (roll < player.golden)
    return rng.between(s.perfect + 0.1, s.overdone - 0.3);
  if (roll < player.golden + (1 - player.golden) * 0.2)
    return rng.between(s.almost, s.perfect - 0.1);
  return rng.between(s.overdone + 0.1, s.burnt - 0.5);
}

function playNight(setup, player, seed) {
  const rng = new Rng(seed * 7919 + 1);
  const night = new Night(game, setup, new Rng(seed));
  const { griddle, queue } = night;
  const plans = new Map();
  let busy = 1.5;
  for (let now = TICK; !night.over; now += TICK) {
    night.step(TICK);
    if (night.over || griddle.assembling || now < busy) continue;
    for (const s of griddle.slots) {
      if (!s || plans.has(s)) continue;
      plans.set(s, {
        flip: plan(player, rng.next() < player.burns, rng),
        serve: plan(player, false, rng),
      });
    }
    const cooked = (s) => s.sideSec - s.shiftSec;
    const done = griddle.slots.findIndex(
      (s) => s?.firstSide && cooked(s) >= plans.get(s).serve,
    );
    const flip = griddle.slots.findIndex(
      (s) => s && !s.firstSide && cooked(s) >= plans.get(s).flip,
    );
    const seated = queue.seats.filter(Boolean);
    const next = seated.sort((a, b) => a.patienceLeft - b.patienceLeft)[0];
    const wanted = [...seated, ...queue.line].reduce((n, c) => n + c.wants, 0);
    const open = griddle.slots.indexOf(null);
    if (done >= 0 && next) {
      night.serve(done, queue.seats.indexOf(next));
      busy = now + 0.6 + player.reactionSec;
    } else if (flip >= 0) {
      griddle.flip(flip);
      busy = now + player.reactionSec;
    } else if (open >= 0 && griddle.slots.filter(Boolean).length < wanted) {
      griddle.beginAssemble(open);
      busy = now + player.reactionSec;
    }
  }
  const made = night.cash + (night.madeIt ? setup.ticket : 0);
  return { madeIt: night.madeIt, made, sold: night.sold };
}

const nights = Number(process.argv[2] ?? 500);
for (const kind of ["phone", "computer"]) {
  const { sellSec, lastOrdersSec } = demo;
  const setup = { ...demo[kind], sellSec, lastOrdersSec };
  for (const [name, player] of Object.entries(PLAYERS)) {
    const played = Array.from({ length: nights }, (_, i) =>
      playNight(setup, player, i + 1),
    );
    const cash = played.map((n) => n.made).sort((a, b) => a - b);
    const at = (share) => cash[Math.floor(share * (nights - 1))];
    const doors = (100 * played.filter((n) => n.madeIt).length) / nights;
    const sold = played.reduce((n, p) => n + p.sold, 0) / nights;
    console.log(
      `${kind.padEnd(8)} ${name.padEnd(7)} makes doors ${doors.toFixed(0)}% ` +
        `(ticket $${setup.ticket}); takes in $${at(0.2)} / $${at(0.5)} / $${at(0.8)} ` +
        `(20th, middle, 80th); sells ${sold.toFixed(1)}`,
    );
  }
}
