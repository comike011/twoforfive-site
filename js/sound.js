const EFFECTS = [
  "sizzle",
  "flip",
  "perfect",
  "served",
  "bad",
  "cash",
  "walkoff",
  "doors",
  "trash",
  "tap",
];
const MUSIC = { lot: "music_lot", song: "song_longWayToMorning" };
// The app's own levels, from tuning.json's audio.
const LEVEL = { lot: 0.3, song: 0.55, effects: 0.8 };

/**
 * Sound, once a tap allows it. Nothing waits for it: on a bad signal, or with
 * audio blocked, the night simply plays silently.
 */
export class Sound {
  constructor(seconds) {
    this.seconds = seconds;
    this.on = true;
    this.context = null;
    this.buffers = new Map();
    this.wanted = null;
    this.playing = null;
  }

  /** Call from every tap: browsers only let sound start from one. */
  unlock() {
    if (!this.context) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      try {
        this.context = new Context();
      } catch {
        return;
      }
      this.master = this.context.createGain();
      this.master.gain.value = this.on ? 1 : 0;
      this.master.connect(this.context.destination);
      for (const name of EFFECTS) this.#load(`sfx_${name}`);
      this.#load(MUSIC.lot).then(() => this.#load(MUSIC.song));
    }
    if (this.context.state !== "running" && !document.hidden)
      this.context.resume().catch(() => {});
  }

  toggle() {
    this.on = !this.on;
    if (this.master) this.master.gain.value = this.on ? 1 : 0;
  }

  /** The page went to the background, or came back. */
  hide(hidden) {
    if (!this.context) return;
    (hidden ? this.context.suspend() : this.context.resume()).catch(() => {});
  }

  effect(name) {
    const buffer = this.buffers.get(`sfx_${name}`);
    if (buffer) this.#start(buffer, LEVEL.effects, {});
  }

  /** "lot", "song" or null. `far` muffles it: the show, heard from the lot. */
  music(name, { far = false } = {}) {
    this.wanted = name && { name, far };
    this.playing?.stop();
    this.playing = null;
    this.#playWanted();
  }

  #playWanted() {
    if (!this.wanted || this.playing) return;
    const { name, far } = this.wanted;
    const buffer = this.buffers.get(MUSIC[name]);
    if (!buffer) return;
    this.playing = this.#start(buffer, LEVEL[name], {
      loopSec: name === "lot" || far ? this.seconds[MUSIC[name]] : 0,
      far,
    });
  }

  #start(buffer, level, { loopSec = 0, far = false }) {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const gain = this.context.createGain();
    gain.gain.value = level;
    if (loopSec) {
      source.loop = true;
      source.loopEnd = Math.min(loopSec, buffer.duration);
    }
    let out = source;
    if (far) {
      const wall = this.context.createBiquadFilter();
      wall.type = "lowpass";
      wall.frequency.value = 600;
      out = source.connect(wall);
    }
    out.connect(gain).connect(this.master);
    source.start();
    return source;
  }

  async #load(name) {
    try {
      const file = await fetch(`assets/${name}.m4a`);
      const data = await file.arrayBuffer();
      // The callback form: older Safari has no promise here.
      const buffer = await new Promise((done, fail) =>
        this.context.decodeAudioData(data, done, fail)?.catch(fail),
      );
      this.buffers.set(name, buffer);
      this.#playWanted();
    } catch {
      // No sound for this one; the game goes on without it.
    }
  }
}
