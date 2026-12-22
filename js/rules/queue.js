/**
 * The table and the line, from the app's CustomerQueue.swift: arrivals,
 * patience, walk-offs and hand-offs. The demo leaves out the special customers.
 */
export class CustomerQueue {
  /**
   * `pace` ({ sandwichSec, slots }) keeps the crowd to what the griddle could
   * serve; without it, everyone who comes gets in line.
   */
  constructor(rules, rng, pace = null) {
    this.rules = rules;
    this.rng = rng;
    this.pace = pace;
    this.seats = Array(rules.tableSeats).fill(null);
    this.line = [];
    this.nextId = 0;
    /** Counts down in expected customers, so a building crowd keeps its pace. */
    this.countdown = null;
  }

  get isEmpty() {
    return this.line.length === 0 && this.seats.every((c) => !c);
  }

  mood({ patienceLeft, patienceSec }) {
    const share = Math.max(0, patienceLeft / patienceSec);
    const m = this.rules.moodShares;
    if (share > m.neutral) return "happy";
    if (share > m.annoyed) return "neutral";
    return share > m.fedUp ? "annoyed" : "fedUp";
  }

  /**
   * Runs the crowd forward. `crowd` is { perMin, pairShare, patienceSec }, or
   * null when nobody new comes. Returns who walked off: { customer, seat },
   * with a null seat for someone who left the line.
   */
  step(dt, crowd) {
    if (crowd) this.#arrive(dt, crowd);
    else this.countdown = null;

    const walked = [];
    this.seats.forEach((c, seat) => {
      if (!c) return;
      c.patienceLeft -= dt;
      if (c.patienceLeft > 0) return;
      walked.push({ customer: c, seat });
      this.seats[seat] = null;
    });
    this.line = this.line.filter((c) => {
      c.patienceLeft -= dt * this.rules.queuePatienceRate;
      if (c.patienceLeft > 0) return true;
      walked.push({ customer: c, seat: null });
      return false;
    });
    this.#fillSeats();
    return walked;
  }

  /** Adds one person now, past the usual chance of it. */
  welcome(wants, patienceSec) {
    this.line.push(this.#customer(wants, patienceSec));
    this.#fillSeats();
  }

  /**
   * Hands a sandwich to whoever's at `seat`: { waiting: true } if they want
   * another, { done: [results] } when the order's complete, null if nobody's there.
   */
  handOff(seat, result) {
    const c = this.seats[seat];
    if (!c) return null;
    c.wants -= 1;
    c.received.push(result);
    if (c.wants > 0) return { waiting: true };
    this.seats[seat] = null;
    this.#fillSeats();
    return { done: c.received };
  }

  clear() {
    this.seats.fill(null);
    this.line = [];
    this.countdown = null;
  }

  #customer(wants, patienceSec) {
    return {
      id: this.nextId++,
      look: this.rng.below(1000),
      ordered: wants,
      wants,
      patienceSec,
      patienceLeft: patienceSec,
      received: [],
    };
  }

  #arrive(dt, { perMin, pairShare, patienceSec }) {
    this.countdown ??= this.#gap();
    this.countdown -= (Math.max(0, perMin) / 60) * dt;
    while (this.countdown <= 0) {
      const wants = this.rng.next() < pairShare ? 2 : 1;
      const c = this.#customer(wants, patienceSec);
      if (this.#couldReach(c)) this.line.push(c);
      this.countdown += this.#gap();
    }
  }

  /** One on average, but sometimes two together and sometimes nobody for a while. */
  #gap() {
    return -Math.log(1 - this.rng.next());
  }

  #secFor(count) {
    return Math.max(1, count / this.pace.slots) * this.pace.sandwichSec;
  }

  /** Whether the line would get to them before they'd give up on it. */
  #couldReach(c) {
    if (!this.pace) return true;
    const ahead = [...this.seats.filter(Boolean), ...this.line];
    const owed = ahead.reduce((n, other) => n + other.wants, 0);
    const willWait = c.patienceSec / this.rules.queuePatienceRate;
    return (
      owed === 0 || this.#secFor(owed) * this.rules.fairPatience <= willWait
    );
  }

  /** The front of the line steps up to open spots at random, patience refilled. */
  #fillSeats() {
    for (;;) {
      const open = this.seats.flatMap((c, i) => (c ? [] : [i]));
      if (!open.length || !this.line.length) return;
      const c = this.line.shift();
      if (this.pace) {
        const seated = this.seats.filter(Boolean);
        const owed = seated.reduce((n, other) => n + other.wants, c.wants);
        const fair = this.#secFor(owed) * this.rules.fairPatience;
        c.patienceSec = Math.max(c.patienceSec, fair);
      }
      c.patienceLeft = c.patienceSec;
      this.seats[open[this.rng.below(open.length)]] = c;
    }
  }
}
