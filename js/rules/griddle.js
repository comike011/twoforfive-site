/**
 * The griddle's rules, from the app's Griddle.swift: hold to assemble, doneness
 * per side, flip and serve. No propane: a demo night never runs out.
 *
 * A side's stage is "cooking", "almost", "flipNow", "overdone" or "burnt".
 * A finished side is "pale", "golden", "brown" or "black".
 * A served sandwich is "perfect", "noTip" or "noPay".
 */
const FACE = {
  cooking: "pale",
  almost: "pale",
  flipNow: "golden",
  overdone: "brown",
  burnt: "black",
};

export function result(a, b) {
  if (a === "golden" && b === "golden") return "perfect";
  const bad = (face) => face === "pale" || face === "black";
  return bad(a) || bad(b) ? "noPay" : "noTip";
}

export class Griddle {
  constructor(rules, rng) {
    this.rules = rules;
    this.rng = rng;
    this.slots = Array(rules.slots).fill(null);
    /** The spot being held and for how long, or null. */
    this.assembling = null;
  }

  stage({ sideSec, shiftSec }) {
    const s = this.rules.sideStagesSec;
    const t = sideSec - shiftSec;
    if (t >= s.burnt) return "burnt";
    if (t >= s.overdone) return "overdone";
    if (t >= s.perfect) return "flipNow";
    if (t >= s.almost) return "almost";
    return "cooking";
  }

  assembleProgress(slot) {
    if (this.assembling?.slot !== slot) return null;
    return Math.min(1, this.assembling.heldSec / this.rules.assembleHoldSec);
  }

  beginAssemble(slot) {
    if (this.assembling || this.slots[slot] !== null) return false;
    this.assembling = { slot, heldSec: 0 };
    return true;
  }

  cancelAssemble() {
    this.assembling = null;
  }

  canServe(slot) {
    return !this.assembling && Boolean(this.slots[slot]);
  }

  flip(slot) {
    const sandwich = this.slots[slot];
    if (!this.canServe(slot) || sandwich.firstSide) return false;
    sandwich.firstSide = FACE[this.stage(sandwich)];
    sandwich.sideSec = 0;
    sandwich.shiftSec = this.#rollShift();
    return true;
  }

  /** Takes a sandwich off and grades it. Unflipped, nobody pays for it. */
  serve(slot) {
    if (!this.canServe(slot)) return null;
    const sandwich = this.slots[slot];
    this.slots[slot] = null;
    if (!sandwich.firstSide) return "noPay";
    return result(sandwich.firstSide, FACE[this.stage(sandwich)]);
  }

  /** Slides a sandwich to another spot; two sandwiches swap. */
  move(from, to) {
    if (from === to || !this.slots[from] || this.slots[to] === undefined)
      return false;
    if ([from, to].includes(this.assembling?.slot)) return false;
    [this.slots[from], this.slots[to]] = [this.slots[to], this.slots[from]];
    return true;
  }

  discard(slot) {
    if (!this.canServe(slot)) return false;
    this.slots[slot] = null;
    return true;
  }

  /** Doors: everything on the griddle is tossed. Returns how many. */
  clearAll() {
    const tossed = this.slots.filter(Boolean).length;
    this.slots.fill(null);
    this.assembling = null;
    return tossed;
  }

  step(dt) {
    for (const sandwich of this.slots) if (sandwich) sandwich.sideSec += dt;
    // After cooking, so a sandwich placed this tick starts at zero.
    const hold = this.assembling;
    if (!hold) return;
    hold.heldSec += dt;
    if (hold.heldSec >= this.rules.assembleHoldSec - 1e-9) {
      this.slots[hold.slot] = {
        sideSec: 0,
        shiftSec: this.#rollShift(),
        firstSide: null,
      };
      this.assembling = null;
    }
  }

  #rollShift() {
    const range = this.rules.stageShiftSec;
    return range > 0 ? this.rng.between(-range, range) : 0;
  }
}
