import { Griddle } from "./griddle.js";
import { CustomerQueue } from "./queue.js";
import { bill } from "./pricing.js";

/** Rules run at a fixed 60 ticks a second, like the app. */
export const TICK = 1 / 60;

const mix = ([from, to], share) => from + (to - from) * share;

/**
 * The demo's one night: a stretch of selling, then doors. `game` holds the
 * app's own numbers (assets/game.json) and `setup` the demo's (demo.json).
 */
export class Night {
  constructor(game, setup, rng) {
    this.setup = setup;
    this.prices = game.prices;
    this.griddle = new Griddle({ ...game.griddle, slots: setup.slots }, rng);
    const g = game.griddle;
    this.sandwichSec =
      g.assembleHoldSec + 2 * g.sideStagesSec.perfect + game.customers.serveSec;
    this.queue = new CustomerQueue(
      { ...game.customers, tableSeats: setup.seats },
      rng,
      { sandwichSec: this.sandwichSec, slots: setup.slots },
    );
    this.cash = 0;
    this.sold = 0;
    this.elapsed = 0;
    /** The clock and everyone's patience wait for the first sandwich. */
    this.started = false;
    this.over = false;
    this.madeIt = false;
    this.shortBy = 0;
    this.queue.welcome(1, setup.crowd.patienceSec);
  }

  get secToDoors() {
    return Math.max(0, this.setup.sellSec - this.elapsed);
  }

  get isLastOrders() {
    return this.started && !this.over && this.secToDoors <= 0;
  }

  /** Who's coming right now, or null once there's no time to feed anyone new. */
  get crowd() {
    const { perMin, pairShare, patienceSec, taperSec, lastCallSec } =
      this.setup.crowd;
    const left = this.secToDoors;
    const waiting = this.queue.line.reduce((n, c) => n + c.wants, 0);
    const needs = this.sandwichSec * (1 + waiting / this.setup.slots);
    if (left < needs || left <= lastCallSec) return null;
    const share = this.elapsed / this.setup.sellSec;
    const taper = Math.min(1, (left - lastCallSec) / (taperSec - lastCallSec));
    return {
      perMin: mix(perMin, share) * taper,
      pairShare: mix(pairShare, share),
      patienceSec,
    };
  }

  /** Returns what happened: { type: "walkedOff", seat } or { type: "doors" }. */
  step(dt) {
    if (this.over) return [];
    this.griddle.step(dt);
    if (!this.started) {
      this.started = this.griddle.slots.some(Boolean);
      return [];
    }
    this.elapsed += dt;
    const events = this.queue
      .step(dt, this.crowd)
      .map(({ customer, seat }) => ({ type: "walkedOff", customer, seat }));
    const late = this.elapsed - this.setup.sellSec;
    if (late >= 0 && (this.queue.isEmpty || late >= this.setup.lastOrdersSec))
      events.push(this.#doors());
    return events;
  }

  /** Hands the sandwich in `slot` to `seat`: { result, paid }, or null. */
  serve(slot, seat) {
    if (this.over || !this.queue.seats[seat]) return null;
    const result = this.griddle.serve(slot);
    if (!result) return null;
    if (result !== "noPay") this.sold += 1;
    const order = this.queue.handOff(seat, result);
    if (!order.done) return { result, paid: null };
    const paid = bill(order.done, this.prices);
    this.cash += paid;
    return { result, paid };
  }

  #doors() {
    this.over = true;
    this.queue.clear();
    this.griddle.clearAll();
    this.madeIt = this.cash >= this.setup.ticket;
    if (this.madeIt) this.cash -= this.setup.ticket;
    else this.shortBy = this.setup.ticket - this.cash;
    return { type: "doors", madeIt: this.madeIt };
  }
}
