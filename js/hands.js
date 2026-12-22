import { slotAt, seatAt, overTrash } from "./layout.js";

/** A few pixels of wobble is still a tap; more than that is a drag. */
const WOBBLE = 4;
/** A dragged sandwich rides this far above the finger, so it can be seen. */
export const LIFT = 14;

/**
 * One finger on the griddle, with the app's rules: hold an empty spot to
 * assemble, tap to flip, drag to serve, move or toss. Other fingers are
 * ignored. `tell` hears what happened: { type, ... } for sounds and pop-ups.
 */
export class Hands {
  constructor(night, layout, tell) {
    this.night = night;
    this.layout = layout;
    this.tell = tell;
    this.finger = null;
    /** { type: "hold" | "press" | "drag", slot, x, y } or null. */
    this.gesture = null;
  }

  down(finger, x, y) {
    if (this.finger !== null || this.night.over) return;
    const slot = slotAt(this.layout, x, y);
    if (slot < 0) return;
    const { griddle } = this.night;
    if (griddle.beginAssemble(slot)) {
      this.#take(finger, { type: "hold", slot, x, y });
      this.tell({ type: "hold" });
    } else if (griddle.canServe(slot)) {
      this.#take(finger, { type: "press", slot, x, y });
    }
  }

  move(finger, x, y) {
    const g = this.gesture;
    if (finger !== this.finger || !g) return;
    if (g.type === "hold") {
      // Sliding off the spot counts as letting go.
      if (slotAt(this.layout, x, y) !== g.slot) this.cancel();
    } else if (g.type === "press") {
      if (Math.hypot(x - g.x, y - g.y) > WOBBLE)
        this.gesture = { type: "drag", slot: g.slot, x, y };
    } else {
      g.x = x;
      g.y = y;
    }
  }

  up(finger, x, y) {
    if (finger !== this.finger) return;
    this.move(finger, x, y);
    const g = this.gesture;
    this.finger = this.gesture = null;
    if (!g) return;
    const { night } = this;
    if (g.type === "hold") night.griddle.cancelAssemble();
    if (g.type === "press" && night.griddle.flip(g.slot))
      this.tell({ type: "flip", slot: g.slot });
    if (g.type === "drag") this.#drop(g.slot, x, y);
  }

  /** The touch was taken away (a call, a rotation, doors): nothing happens. */
  cancel() {
    if (this.gesture?.type === "hold") this.night.griddle.cancelAssemble();
    this.finger = this.gesture = null;
  }

  /** The slot being dragged, or null. */
  get dragging() {
    return this.gesture?.type === "drag" ? this.gesture.slot : null;
  }

  get isOverTrash() {
    const g = this.gesture;
    return g?.type === "drag" && this.#trashed(g.x, g.y);
  }

  #trashed(x, y) {
    return overTrash(this.layout, x, y) || overTrash(this.layout, x, y - LIFT);
  }

  #drop(slot, x, y) {
    const { night, layout } = this;
    const seat = seatAt(layout, x, y - LIFT);
    if (this.#trashed(x, y)) {
      if (night.griddle.discard(slot)) this.tell({ type: "toss" });
    } else if (seat >= 0) {
      const served = night.serve(slot, seat);
      if (served) this.tell({ type: "serve", seat, ...served });
    } else {
      const to = slotAt(layout, x, y - LIFT);
      if (to >= 0) night.griddle.move(slot, to);
    }
  }

  #take(finger, gesture) {
    this.finger = finger;
    this.gesture = gesture;
  }
}
