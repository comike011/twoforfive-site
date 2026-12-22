import { flamePixels, griddlePixels } from "./griddle-art.js";
import { LIFT } from "./hands.js";
import { PERSON_H, PERSON_W, SLICE_W } from "./layout.js";

const load = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

export async function loadArt() {
  const json = (url) => fetch(url).then((r) => r.json());
  const [game, places, sheet, day, gold, night] = await Promise.all([
    json("assets/game.json"),
    json("assets/sprites.json"),
    load("assets/sprites.png"),
    load("assets/lot-day.png"),
    load("assets/lot-gold.png"),
    load("assets/lot-night.png"),
  ]);
  return { game, places, sheet, lots: { day, gold, night } };
}

/** Everything is drawn in game pixels, always whole, from the game's own art. */
export class Pen {
  constructor(canvas, art) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.art = art;
    this.colors = art.game.colors;
    this.words = new Map();
    this.griddles = new Map();
  }

  /** One canvas pixel per game pixel; CSS scales it up with hard edges. */
  resize({ w, h, scale }, dpr) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = `${(w * scale) / dpr}px`;
    this.canvas.style.height = `${(h * scale) / dpr}px`;
    this.ctx.imageSmoothingEnabled = false;
  }

  box(x, y, w, h, color) {
    this.ctx.fillStyle = this.colors[color];
    this.ctx.fillRect(x, y, w, h);
  }

  frame(x, y, w, h, fill, edge) {
    this.box(x, y, w, h, edge);
    this.box(x + 1, y + 1, w - 2, h - 2, fill);
  }

  sprite(name, x, y, times = 1, rows = null) {
    const [sx, sy, w, full] = this.art.places.sprites[name];
    const h = rows ?? full;
    this.ctx.drawImage(
      this.art.sheet,
      sx,
      sy,
      w,
      h,
      Math.round(x),
      Math.round(y),
      w * times,
      h * times,
    );
  }

  textWidth(words, font = "small", times = 1) {
    return (words.length * (font === "big" ? 6 : 4) - 1) * times;
  }

  /** Pixel-font capitals. `align` is "left", "center" or "right" of x. */
  text(words, x, y, color, options = {}) {
    const { font = "small", times = 1, align = "left", shadow } = options;
    if (shadow)
      this.text(words, x + times, y + times, shadow, {
        ...options,
        shadow: null,
      });
    const width = this.textWidth(words, font, times);
    if (align === "center") x -= width / 2;
    if (align === "right") x -= width;
    const key = `${font}|${color}|${words}`;
    let art = this.words.get(key);
    if (!art) {
      art = document.createElement("canvas");
      art.width = Math.max(1, width / times);
      art.height = font === "big" ? 7 : 5;
      const ctx = art.getContext("2d");
      ctx.fillStyle = this.colors[color];
      const glyphs = this.art.game.fonts[font];
      [...words.toUpperCase()].forEach((ch, i) =>
        (glyphs[ch] ?? glyphs[" "]).forEach((row, gy) =>
          [...row].forEach((dot, gx) => {
            if (dot === "X")
              ctx.fillRect(i * (font === "big" ? 6 : 4) + gx, gy, 1, 1);
          }),
        ),
      );
      this.words.set(key, art);
    }
    this.ctx.drawImage(
      art,
      Math.round(x),
      Math.round(y),
      art.width * times,
      art.height * times,
    );
  }

  /** The biggest of double and single size that fits in `room`. */
  headline(words, x, y, room, color = "GY") {
    const times = this.textWidth(words, "big", 2) <= room ? 2 : 1;
    this.text(words, x, y + (times === 1 ? 4 : 0), color, {
      font: "big",
      times,
      align: "center",
      shadow: "K",
    });
  }

  button({ x, y, w, h, label, main }) {
    this.box(x, y, w, h, "K");
    this.box(x + 1, y + 1, w - 2, h - 2, main ? "GY" : "UI_EDGE");
    const font = this.textWidth(label, "big") <= w - 6 ? "big" : "small";
    this.text(
      label,
      x + w / 2,
      y + Math.floor((h - (font === "big" ? 7 : 5)) / 2),
      main ? "K" : "W",
      { font, align: "center" },
    );
  }

  // The lot

  backdrop(layout, phase) {
    const { x, y } = layout.lot;
    const image = this.art.lots[phase];
    const { ctx } = this;
    // More sky above and more pavement below, for tall phones.
    if (y > 0) ctx.drawImage(image, 0, 0, 8, 1, 0, 0, layout.w, y);
    for (let below = y + image.height; below < layout.h; below += 84)
      ctx.drawImage(image, 0, 120, image.width, 84, x, below, image.width, 84);
    ctx.drawImage(image, x, y);
  }

  griddle({ x, y, w, plateW, pitch, columns }, flame) {
    const key = `${plateW}|${pitch}`;
    let art = this.griddles.get(key);
    if (!art) {
      art = document.createElement("canvas");
      art.width = w;
      art.height = 100;
      const ctx = art.getContext("2d");
      griddlePixels(plateW, pitch, columns).forEach((color, i) => {
        if (!color) return;
        ctx.fillStyle = this.colors[color];
        ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
      });
      this.griddles.set(key, art);
    }
    this.ctx.drawImage(art, x, y);
    if (flame === null) return;
    for (const [fx, fy, color] of flamePixels(plateW, flame))
      this.box(x + fx, y + fy, 1, 1, color);
  }

  sandwich({ firstSide }, stage, x, y) {
    const top = !firstSide || firstSide === "pale" ? "raw" : firstSide;
    this.sprite(`sandwich.${top}.${stage}`, x - 18, y - 13);
  }

  customer({ look, ordered, wants }, mood, { x, bottom }) {
    const left = x - PERSON_W / 2;
    const top = bottom - PERSON_H;
    this.sprite(
      `person.${look % this.art.places.people}.${mood}`,
      left,
      top,
      2,
      23,
    );
    if (mood === "fedUp") this.sprite("steam", left, top, 2);
    if (ordered > 1) this.sprite(`bubble.${wants}`, left + 20, top - 10);
  }

  /** The cooler, tip jar, propane and trash. `jar` is how full, 0 to 1. */
  gear(layout, jar, trashOpen) {
    const { table, tank, trash } = layout;
    if (table) {
      this.sprite("table.empty", table.x, table.y);
      const rows = Math.round(Math.min(1, jar) * 18);
      const [sx, sy] = this.art.places.sprites["table.full"];
      if (rows)
        this.ctx.drawImage(
          this.art.sheet,
          sx + 28,
          sy + 25 - rows,
          20,
          rows,
          table.x + 28,
          table.y + 25 - rows,
          20,
          rows,
        );
      // Bread never runs out in the demo, so the cooler doesn't count it.
      this.box(table.x + 1, table.y + 17, 26, 5, "CRATE");
    }
    this.sprite("tank", tank.x, tank.y);
    if (trashOpen) this.sprite("trash.open", trash.x, trash.y - 3);
    else this.sprite("trash", trash.x, trash.y);
  }

  lot(layout, night, hands, now) {
    const { griddle } = night;
    this.backdrop(layout, "day");
    const { line } = night.queue;
    if (layout.line)
      layout.line
        .map((spot, i) => [spot, line[i]])
        .reverse()
        .forEach(([spot, c]) => {
          if (c)
            this.sprite(
              `person.${c.look % this.art.places.people}.${night.queue.mood(c)}`,
              spot.x,
              spot.bottom - 32,
            );
        });
    const more = line.length - (layout.line?.length ?? 0);
    if (more > 0)
      this.sprite(`sign.${Math.min(9, more)}`, layout.sign.x, layout.sign.y);
    night.queue.seats.forEach((c, i) => {
      if (c) this.customer(c, night.queue.mood(c), layout.seats[i]);
    });
    this.griddle(layout.griddle, Math.floor(now * 10) % 3);
    this.gear(
      layout,
      night.cash / (night.setup.ticket * 1.5),
      hands.isOverTrash,
    );

    griddle.slots.forEach((s, i) => {
      const { x, y } = layout.slots[i];
      if (!s) this.sprite("spot", x - SLICE_W / 2, y - 13);
      else if (hands.dragging !== i) this.sandwich(s, griddle.stage(s), x, y);
    });
    griddle.slots.forEach((s, i) => {
      const { x, y } = layout.slots[i];
      if (s && hands.dragging !== i) this.smoke(griddle.stage(s), x, y);
      const held = griddle.assembleProgress(i);
      if (held !== null) {
        this.frame(x - 16, y - 21, SLICE_W, 4, "STEEL_D", "EDGE");
        this.box(x - 15, y - 20, Math.round(held * 30), 2, "W");
      }
    });
    if (hands.dragging !== null) {
      const s = griddle.slots[hands.dragging];
      const { x, y } = hands.gesture;
      if (s)
        this.sandwich(s, griddle.stage(s), Math.round(x), Math.round(y) - LIFT);
    }
  }

  smoke(stage, x, y) {
    if (stage === "overdone") this.sprite("smoke.overdone", x - 16, y - 25);
    if (stage === "burnt") this.sprite("smoke.burnt", x - 16, y - 34);
  }

  hud(layout, night) {
    const { x, y, w } = layout.hud;
    const { ticket } = night.setup;
    if (layout.upright) this.box(x, y, w, 15, "K");
    else this.box(x, y, w, 15, "UI_BG");
    this.text(`$${night.cash}`, x + 5, y + 4, "GY", { font: "big" });
    const made = night.cash >= ticket;
    this.text(
      made ? "TICKET MONEY!" : `TICKET $${ticket}`,
      x + 30,
      y + 5,
      made ? "GG" : "UI_DIM",
    );
    const left = Math.ceil(night.secToDoors);
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    const words = night.isLastOrders ? "LAST ORDERS" : `DOORS IN ${clock}`;
    this.text(words, layout.clock.x, layout.clock.y, left <= 10 ? "GY" : "W", {
      font: "big",
      times: layout.clock.scale,
      align: "center",
      shadow: layout.upright ? "K" : null,
    });
  }

  /** A first-timer's prompt over a spot. It never stops the game. */
  prompt(layout, slot, words) {
    const { x, y } = layout.slots[slot];
    const w = this.textWidth(words) + 8;
    const left = Math.min(Math.max(2, Math.round(x - w / 2)), layout.w - w - 2);
    this.frame(left, y - 30, w, 11, "W", "K");
    this.box(x - 1, y - 20, 3, 1, "W");
    this.box(x, y - 19, 1, 1, "W");
    this.text(words, left + 4, y - 27, "K");
  }

  // The show, from the app's BandArt.stage and StageArt.crowd. `sx` and `sy`
  // turn the app's stage coordinates (from the bottom left) into ours.

  stage(layout, x0, y0, now, still) {
    const X = (x) => x + x0;
    const box = (x, y, w, h, color) => this.box(X(x), y0 - y - h, w, h, color);
    this.box(0, 0, layout.w, layout.h, "NIGHT_1");
    const left = -x0 - (-x0 % 48) - 48;
    const right = layout.w - x0;
    for (let x = left; x < right; x += 12) box(x, 44, 6, 120, "NIGHT_2");
    const rig = [
      "TD_PINK",
      "STUB_BLUE",
      "GY",
      "TD_PURPLE",
      "FLOOD",
      "TD_ORANGE",
    ];
    const cans = [12, 36, 60, 84, 108, 132, 156];
    cans.forEach((x, i) => {
      // Slower than the app's: it's a web page, and flashing lights bother people.
      const beat = still ? 0 : Math.floor(now / (0.35 + (i % 3) * 0.03));
      const lean = (beat + i) % 2 ? 1 : -1;
      this.ctx.fillStyle = this.colors[rig[(i + (beat >> 1)) % rig.length]];
      for (let down = 0; down < 98; down++) {
        const cx = 32 + Math.trunc((lean * down * 18) / 98);
        const half = 1 + Math.floor(down / 12);
        for (let px = cx - half; px <= cx + half; px++)
          if ((px + 97 - down) % 2 === 0)
            this.ctx.fillRect(X(x - 32 + px), y0 - 142 + down, 1, 1);
      }
    });
    box(left, 154, right - left, 1, "SILVER_D");
    box(left, 148, right - left, 1, "SILVER_D");
    for (let x = left; x < right; x += 6)
      for (let k = 0; k < 5; k++) box(x + k, 149 + k, 1, 1, "SILVER");
    for (const x of cans) {
      box(x - 2, 143, 5, 5, "STEEL_D");
      box(x - 1, 143, 3, 1, "W");
    }
    box(left, 30, right - left, 14, "BROWN_D");
    for (let x = left; x < right; x += 16) box(x, 31, 1, 13, "K");
    box(left, 43, right - left, 1, "BROWN");
    box(130, 44, 48, 9, "BROWN_D");
    box(130, 52, 48, 1, "BROWN");
    for (const x of [40, 108])
      for (const [y, h] of [
        [44, 18],
        [62, 14],
      ]) {
        box(x, y, 18, h, "K");
        for (let py = 0; py < h - 2; py++)
          for (let px = 0; px < 16; px++)
            box(
              x + 1 + px,
              y + 1 + py,
              1,
              1,
              (px + py) % 2 ? "UI_BG" : "STEEL_D",
            );
      }
    const f = still ? 0 : Math.floor(now * 8) % 4;
    const sway = still ? 0 : Math.floor(now * 2) % 2;
    this.sprite(`band.keys.${f}`, X(2), y0 - 78);
    this.sprite(`band.guitar.${f}`, X(50 + sway), y0 - 72);
    this.sprite(`band.bass.${f}`, X(84), y0 - 72 + sway);
    this.sprite(`band.drums.${f}`, X(136), y0 - 84);
    // The crowd in silhouette, and the dark in front of them.
    this.box(0, y0 - 30, layout.w, layout.h, "K");
    for (let x = left, i = 0; x < right; x += 9, i++) {
      const h = (i * 7 + ((i * i) % 5)) % 5;
      box(x, 0, 8, 34 + h, "K");
      box(x + 2, 34 + h, 4, 5, "K");
      if ((i * 5) % 4 === 1) box(x + 6, 36 + h, 2, 12, "K");
    }
  }

  setlist(sets, shown, x, y, w) {
    const rows = sets.flat().length + sets.length;
    this.frame(x, y, w, rows * 8 + 8, "UI_CARD", "UI_EDGE");
    let at = y + 5;
    let n = 0;
    sets.forEach((set, i) => {
      if (n < shown)
        this.text(
          i === sets.length - 1 ? "ENCORE" : `SET ${i + 1}`,
          x + 5,
          at,
          "UI_DIM",
        );
      at += 8;
      for (const song of set) {
        if (n++ < shown) {
          this.text(
            song.title,
            x + 8,
            at,
            song.highlight ? "UI_GOLD" : "UI_BRIGHT",
          );
          this.text(
            song.length,
            x + w - 5,
            at,
            song.highlight ? "UI_GOLD" : "UI_DIM",
            { align: "right" },
          );
        }
        at += 8;
      }
    });
    return rows * 8 + 8;
  }
}
