import { loadArt, Pen } from "./draw.js";
import { Hands } from "./hands.js";
import { makeLayout } from "./layout.js";
import { Night, TICK } from "./rules/night.js";
import { Rng } from "./rules/rng.js";
import { locked, spoken } from "./screens.js";
import { Sound } from "./sound.js";

const box = document.getElementById("game");
const canvas = box.querySelector("canvas");
const controls = document.getElementById("controls");
const status = document.getElementById("status");
const still = matchMedia("(prefers-reduced-motion: reduce)");

const [art, demo] = await Promise.all([
  loadArt(),
  fetch("demo.json").then((r) => r.json()),
]);
const { game } = art;
const pen = new Pen(canvas, art);
const sound = new Sound(game.seconds);

// A phone plays six spots and four customers whichever way it's held.
const isPhone =
  matchMedia("(pointer: coarse)").matches &&
  Math.min(screen.width, screen.height) < 600;
const setup = {
  ...(isPhone || innerHeight > innerWidth ? demo.phone : demo.computer),
  sellSec: demo.sellSec,
  lastOrdersSec: demo.lastOrdersSec,
};

const buy = `GET THE GAME ${demo.price}`;
const sets = game.setlist.map((set) =>
  set.map((s, i) => ({
    ...s,
    length: `${s.minutes + (i % 2)}:${String((s.title.length * 23) % 60).padStart(2, "0")}`,
  })),
);

const state = {
  screen: "title",
  /** Seconds on this screen: game time, so it stops when the page is hidden. */
  sec: 0,
  night: null,
  hands: null,
  pops: [],
  learned: { hold: false, flip: false, serve: false },
};
let layout;
/** The screen the controls were last built for. */
let shownOn = null;

// Screens

function go(screen) {
  state.screen = screen;
  state.sec = 0;
  box.dataset.screen = screen;
  document.body.classList.toggle("playing", screen === "lot");
  if (screen === "lot") {
    state.night = new Night(game, setup, new Rng(Date.now()));
    state.hands = new Hands(state.night, layout, hear);
    state.pops = [];
  }
  if (screen === "lot") sound.music("lot");
  else if (screen === "show") sound.music("song");
  else if (screen === "miss") sound.music("song", { far: true });
  else if (screen === "title") sound.music(null);
  status.textContent = spoken(screen, state.night);
  putControls();
}

/** The buttons: drawn on the canvas, with real ones over them to press. */
function buttons() {
  const { w, h, upright, ox, oy } = layout;
  const mid = Math.round(w / 2);
  const wide = Math.min(170, w - 24);
  const column = (top, items) =>
    items.map((item, i) => ({
      x: Math.round(mid - wide / 2),
      y: top + i * 29,
      w: wide,
      h: 25,
      ...item,
    }));
  const row = (top, items) =>
    items.map((item, i) => ({
      x: ox + (items.length === 1 ? 95 : 24 + i * 138),
      y: top,
      w: 134,
      h: 24,
      ...item,
    }));
  const put = (top, wideTop, items) =>
    upright ? column(h - top, items) : row(oy + wideTop, items);
  const play = (label) => ({ label, act: () => go("lot"), main: true });
  const get = { label: buy, href: demo.appStore };
  switch (state.screen) {
    case "title":
      return put(75, 128, [play("PLAY ONE NIGHT"), get]);
    case "miss":
      return put(75, 128, [play("TRY AGAIN"), get]);
    case "end":
      return put(94, 128, [
        { ...get, main: true },
        { ...play("PLAY AGAIN"), main: false },
      ]);
    default:
      return [];
  }
}

/** The way down to the rest of the page, or null on screens without one. */
function moreSpot() {
  const { w, h, upright, oy } = layout;
  if (state.screen !== "title" && state.screen !== "end") return null;
  const y = upright ? h - 14 : oy + (state.screen === "title" ? 158 : 169);
  return { x: Math.round(w / 2) - 70, y: y - 6, w: 140, h: 20, textY: y };
}

function putControls() {
  // The controls are rebuilt, so someone using a keyboard stays on the one they
  // were on, or moves to the new screen's first.
  const focused = document.activeElement;
  const held = [...controls.children].indexOf(focused);
  const byKeyboard = held >= 0 && focused.matches(":focus-visible");
  const css = layout.scale / devicePixelRatio;
  const place = (el, { x, y, w, h }) => {
    el.style.left = `${x * css}px`;
    el.style.top = `${y * css}px`;
    el.style.width = `${w * css}px`;
    el.style.height = `${h * css}px`;
    return el;
  };
  controls.replaceChildren(
    ...buttons().map((b) => {
      const el = document.createElement(b.href ? "a" : "button");
      el.textContent = b.label;
      if (b.href) el.href = b.href;
      if (b.act)
        el.addEventListener("click", () => {
          sound.unlock();
          sound.effect("tap");
          b.act();
        });
      return place(el, b);
    }),
  );
  if (state.screen === "lot") {
    const el = document.createElement("button");
    el.textContent = "Back to the start";
    el.className = "back";
    el.addEventListener("click", () => go("title"));
    controls.append(el);
  }
  const more = moreSpot();
  if (more) {
    const el = document.createElement("a");
    el.textContent = "More about the game";
    el.href = "#more";
    controls.append(place(el, more));
  }
  if (state.screen === "show") {
    const el = document.createElement("button");
    el.textContent = "Go on";
    el.addEventListener("click", () => {
      sound.unlock();
      go("end");
    });
    controls.append(place(el, { x: 0, y: 0, w: layout.w, h: layout.h }));
  }
  const el = document.createElement("button");
  el.textContent = sound.on ? "Turn sound off" : "Turn sound on";
  el.addEventListener("click", () => {
    sound.unlock();
    sound.toggle();
    putControls();
  });
  controls.append(place(el, soundSpot(6)));
  const to = controls.children[shownOn === state.screen ? held : 0];
  shownOn = state.screen;
  if (byKeyboard) to?.focus({ preventScroll: true });
}

// A tap meant for the griddle mustn't land on a button that just appeared.
controls.addEventListener(
  "click",
  (e) => {
    if (!locked(state.screen, state.sec)) return;
    e.preventDefault();
    e.stopPropagation();
  },
  { capture: true },
);

function soundSpot(room = 0) {
  const { hud } = layout;
  const spot = { x: hud.x + hud.w - 17, y: hud.y + 2, w: 13, h: 11 };
  return {
    x: spot.x - room,
    y: spot.y - 2,
    w: spot.w + room + 4,
    h: spot.h + room + 4,
  };
}

function resize() {
  const wide = box.clientWidth;
  const tall = box.clientHeight;
  // The lot's picture is only so wide, so a very wide window frames it.
  const w = wide > tall ? Math.min(wide, Math.floor(tall * 2.15)) : wide;
  layout = makeLayout(w, tall, devicePixelRatio, setup);
  box.style.setProperty("--stage", `${w}px`);
  pen.resize(layout, devicePixelRatio);
  if (state.hands) {
    state.hands.cancel();
    state.hands.layout = layout;
  }
  putControls();
}

// What happened, heard and seen

const HEARD = {
  hold: "sizzle",
  flip: "flip",
  toss: "trash",
  perfect: "perfect",
  noTip: "served",
  noPay: "bad",
};

function pop(words, color, x, y) {
  state.pops.push({ words, color, x, y, sec: 0 });
}

function hear(e) {
  const { learned } = state;
  if (e.type === "flip") learned.flip = true;
  if (e.type === "toss")
    pop("TOSSED", "W", layout.trash.x + 6, layout.trash.y - 8);
  if (e.type !== "serve") {
    if (e.type !== "hold") sound.effect(HEARD[e.type]);
    return;
  }
  learned.serve = true;
  sound.effect(HEARD[e.result]);
  const { x, bottom } = layout.seats[e.seat];
  const y = bottom - 40;
  if (e.paid === null) {
    pop(
      { perfect: "PERFECT", noTip: "OK", noPay: "YUCK" }[e.result],
      "W",
      x,
      y,
    );
    return;
  }
  if (e.paid > 0) sound.effect("cash");
  const color = e.paid === 0 ? "GR" : e.result === "perfect" ? "GG" : "W";
  pop(`+$${e.paid}`, color, x, y);
}

function tick() {
  state.sec += TICK;
  state.pops = state.pops.filter((p) => (p.sec += TICK) < 0.9);
  if (state.screen !== "lot") return;
  const { night, learned } = state;
  const before = night.griddle.slots.filter(Boolean).length;
  const events = night.step(TICK);
  if (night.griddle.slots.filter(Boolean).length > before) {
    sound.effect("sizzle");
    learned.hold = true;
  }
  for (const e of events) {
    if (e.type === "doors") {
      sound.effect("doors");
      state.hands.cancel();
      go(e.madeIt ? "show" : "miss");
    } else if (e.seat !== null) {
      sound.effect("walkoff");
      const { x, bottom } = layout.seats[e.seat];
      pop("TOO SLOW", "GR", x, bottom - 40);
    }
  }
}

/** The first-timer's prompts, each until it's been done once. */
function prompt() {
  const { griddle } = state.night;
  const { learned } = state;
  if (!learned.hold)
    return griddle.assembling ? null : [0, "PRESS AND HOLD HERE"];
  const stages = griddle.slots.map((s) => s && griddle.stage(s));
  const at = (stage, flipped) =>
    griddle.slots.findIndex(
      (s, i) => s && stages[i] === stage && Boolean(s.firstSide) === flipped,
    );
  if (!learned.flip) {
    const ready = at("flipNow", false);
    if (ready >= 0) return [ready, "GOLDEN! TAP TO FLIP"];
    const cooking = griddle.slots.findIndex((s) => s && !s.firstSide);
    if (
      cooking >= 0 &&
      stages[cooking] !== "overdone" &&
      stages[cooking] !== "burnt"
    )
      return [cooking, "WAIT FOR MELTED CHEESE"];
    return cooking >= 0 ? [cooking, "TAP TO FLIP"] : null;
  }
  if (!learned.serve) {
    const ready = at("flipNow", true);
    if (ready >= 0) return [ready, "DRAG TO A CUSTOMER"];
  }
  return null;
}

// Drawing

function sceneBehind(phase, lit) {
  pen.backdrop(layout, phase);
  if (lit)
    [3, 8, 13, 17, 5, 2]
      .slice(0, layout.seats.length)
      .forEach((look, i) =>
        pen.customer(
          { look, ordered: i === 1 && layout.upright ? 2 : 1, wants: 2 },
          "happy",
          layout.seats[i],
        ),
      );
  pen.griddle(layout.griddle, lit ? Math.floor(state.sec * 10) % 3 : null);
  if (!lit) return;
  const cooked = [
    null,
    "golden",
    null,
    "golden",
    null,
    "golden",
    null,
    "golden",
  ];
  const stages = [
    "almost",
    "flipNow",
    "cooking",
    "almost",
    "flipNow",
    "cooking",
    "cooking",
    "flipNow",
  ];
  layout.slots.forEach(({ x, y }, i) =>
    pen.sandwich({ firstSide: cooked[i] }, stages[i], x, y),
  );
}

const paint = {
  title() {
    sceneBehind("gold", true);
    const { w, h, upright, ox, oy } = layout;
    const mid = Math.round(w / 2);
    // Upright there's sky to write on; wide, the words need their own card.
    if (!upright) pen.frame(ox + 16, oy, 288, 32, "K", "UI_EDGE");
    pen.headline("TWO FOR FIVE", mid, upright ? 16 : oy + 5, w - 40);
    pen.text(
      "GRILLED CHEESE ON SUMMER TOUR",
      mid,
      upright ? 35 : oy + 23,
      "W",
      { align: "center" },
    );
    if (upright) {
      pen.box(0, h - 82, w, 82, "K");
    } else {
      pen.frame(ox + 16, oy + 118, 288, 52, "K", "UI_EDGE");
    }
  },

  lot() {
    const { night, hands } = state;
    pen.lot(layout, night, hands, state.sec);
    pen.hud(layout, night);
    const hint = prompt();
    if (hint) pen.prompt(layout, ...hint);
    for (const p of state.pops)
      pen.text(p.words, p.x, p.y - Math.floor(p.sec * 10), p.color, {
        font: "big",
        align: "center",
        shadow: "K",
      });
  },

  show() {
    const { w, h, upright, ox, oy } = layout;
    const mid = Math.round(w / 2);
    const songs = sets.flat();
    const long = game.seconds[`song_${game.song}`];
    const total = songs.reduce((n, s) => n + s.minutes, 0);
    let at = 0;
    const shown = songs.filter((s) => {
      const starts = at / total;
      at += s.minutes;
      return state.sec / long >= starts;
    }).length;
    const blink = still.matches || Math.floor(state.sec * 2) % 2 === 0;
    if (upright) {
      const floor = h < 310 ? 172 : 184;
      pen.stage(layout, mid - 87, floor, state.sec, still.matches);
      pen.text("TONIGHT'S SHOW", mid, floor - 168, "UI_BRIGHT", {
        align: "center",
      });
      const y = floor - 20;
      pen.headline("YOU MADE DOORS!", mid, y, w - 4);
      const list = pen.setlist(sets, shown, 12, y + 19, w - 24);
      if (blink)
        pen.text(
          "TAP TO GO ON",
          mid,
          Math.min(h - 9, y + list + 24),
          "UI_DIM",
          { align: "center" },
        );
    } else {
      pen.stage(layout, ox, oy + 180, state.sec, still.matches);
      pen.text("TONIGHT'S SHOW", ox + 8, oy + 6, "UI_BRIGHT");
      pen.setlist(sets, shown, ox + 184, oy + 20, 132);
      pen.headline("YOU MADE DOORS!", ox + 92, oy + 151, 184);
      if (blink)
        pen.text("TAP TO GO ON", ox + 92, oy + 171, "UI_DIM", {
          align: "center",
        });
    }
  },

  miss() {
    sceneBehind("night", false);
    const { w, h, upright, ox, oy } = layout;
    const mid = Math.round(w / 2);
    const top = upright ? 24 : oy + 20;
    pen.headline(`$${state.night.shortBy} SHORT`, mid, top, w - 16, "GR");
    pen.text("DOORS CLOSED WITHOUT YOU.", mid, top + 22, "W", {
      align: "center",
    });
    pen.text("YOU CAN HEAR THEM FROM THE LOT.", mid, top + 31, "W", {
      align: "center",
    });
    if (upright) pen.box(0, h - 82, w, 82, "K");
    else pen.frame(ox + 16, oy + 118, 288, 44, "K", "UI_EDGE");
  },

  end() {
    const { w, h, upright, ox, oy } = layout;
    const mid = Math.round(w / 2);
    pen.box(0, 0, w, h, "UI_CARD");
    const lines = [
      "$3 A SANDWICH, OR TWO FOR FIVE.",
      "KEEP THE VAN ALIVE. CATCH THE RARE",
      "SONG. THREE TOURS, 40 TICKET STUBS.",
    ];
    const top = upright ? 22 : oy + 14;
    pen.headline("1 SHOW DOWN", mid, top, w - 8);
    pen.text("KEEP THE TOUR GOING", mid, top + 22, "W", {
      font: "big",
      align: "center",
    });
    // The lot at golden hour, as a postcard.
    const roomTop = top + 38;
    const words = upright ? h - 134 : oy + 96;
    const tall = Math.min(100, words - roomTop - 8);
    const across = Math.min(upright ? w - 24 : 288, 260);
    if (tall >= 30) {
      const x = Math.round(mid - across / 2);
      pen.box(x - 1, roomTop - 1, across + 2, tall + 2, "UI_EDGE");
      pen.ctx.drawImage(
        art.lots.gold,
        205 - Math.round(across / 2),
        tall < 60 ? 44 : 100 - tall,
        across,
        tall,
        x,
        roomTop,
        across,
        tall,
      );
    }
    lines.forEach((line, i) =>
      pen.text(line, mid, words + i * 9, "W", { align: "center" }),
    );
    const foot = "NO ADS. NO ACCOUNTS. FOR IPHONE.";
    pen.text(foot, mid, upright ? h - 31 : oy + 158, "UI_DIM", {
      align: "center",
    });
  },
};

function draw() {
  paint[state.screen]();
  buttons().forEach((b) => pen.button(b));
  const more = moreSpot();
  if (more) {
    const words =
      state.screen === "title"
        ? "FREE DEMO. MORE ABOUT THE GAME"
        : "MORE ABOUT THE GAME";
    const x = Math.round(layout.w / 2) - 4;
    pen.text(words, x, more.textY, "UI_DIM", { align: "center" });
    const arrow = x + Math.ceil(pen.textWidth(words) / 2) + 5;
    for (let i = 0; i < 3; i++)
      pen.box(arrow + i, more.textY + 1 + i, 5 - i * 2, 1, "GY");
  }
  const s = soundSpot();
  pen.frame(s.x, s.y, 17, 15, "K", "UI_EDGE");
  // A speaker, with waves when it's on and a cross when it's off.
  pen.box(s.x + 3, s.y + 6, 2, 3, "W");
  pen.box(s.x + 5, s.y + 5, 1, 5, "W");
  pen.box(s.x + 6, s.y + 4, 1, 7, "W");
  if (sound.on) {
    pen.box(s.x + 9, s.y + 6, 1, 3, "W");
    pen.box(s.x + 11, s.y + 5, 1, 5, "W");
  } else {
    for (let i = 0; i < 5; i++) {
      pen.box(s.x + 9 + i, s.y + 5 + i, 1, 1, "GR");
      pen.box(s.x + 13 - i, s.y + 5 + i, 1, 1, "GR");
    }
  }
}

// Fingers

const point = (e) => {
  const r = canvas.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * layout.w) / r.width,
    ((e.clientY - r.top) * layout.h) / r.height,
  ];
};
canvas.addEventListener("pointerdown", (e) => {
  if (state.screen !== "lot" || e.button > 0) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  state.hands.down(e.pointerId, ...point(e));
});
canvas.addEventListener("pointermove", (e) =>
  state.hands?.move(e.pointerId, ...point(e)),
);
canvas.addEventListener("pointerup", (e) => {
  sound.unlock();
  state.hands?.up(e.pointerId, ...point(e));
});
canvas.addEventListener("pointercancel", () => state.hands?.cancel());
// Holding a spot must never select, zoom, scroll or bring up a menu.
for (const type of ["touchstart", "touchmove", "contextmenu", "gesturestart"])
  canvas.addEventListener(
    type,
    (e) => {
      if (state.screen === "lot") e.preventDefault();
    },
    { passive: false },
  );
document.addEventListener("visibilitychange", () => {
  state.hands?.cancel();
  sound.hide(document.hidden);
});

/** A heading below the game, in the game's lettering. The words stay as text. */
function pixelHeading(el) {
  const words = el.textContent.trim().toUpperCase();
  const lettering = document.createElement("canvas");
  lettering.width = pen.textWidth(words, "big");
  lettering.height = 7;
  lettering.style.aspectRatio = `${lettering.width} / 7`;
  lettering.style.width = `${lettering.width * 3}px`;
  lettering.setAttribute("aria-hidden", "true");
  const ctx = lettering.getContext("2d");
  ctx.fillStyle = game.colors.GY;
  [...words].forEach((ch, i) =>
    game.fonts.big[ch].forEach((row, y) =>
      [...row].forEach((dot, x) => {
        if (dot === "X") ctx.fillRect(i * 6 + x, y, 1, 1);
      }),
    ),
  );
  const text = document.createElement("span");
  text.className = "unseen";
  text.textContent = el.textContent;
  el.replaceChildren(lettering, text);
}

// The clock: fixed ticks, and a stall only ever catches up a quarter second.
let last = performance.now();
let owed = 0;
let next;
function frame(now) {
  owed += Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  for (; owed >= TICK; owed -= TICK) tick();
  draw();
  next = requestAnimationFrame(frame);
}

new ResizeObserver(resize).observe(box);
resize();
go("title");
box.classList.add("ready");
for (const el of document.querySelectorAll("[data-pixels]")) pixelHeading(el);
next = requestAnimationFrame(frame);

// For the screenshots and tests in tools/: jump to any screen.
if (["localhost", "127.0.0.1"].includes(location.hostname))
  window.demo = {
    state,
    go,
    tick,
    setup,
    /** The link preview: the title's picture with no buttons. */
    poster() {
      cancelAnimationFrame(next);
      controls.replaceChildren();
      sceneBehind("gold", true);
      const { w, oy, ox } = layout;
      const mid = Math.round(w / 2);
      pen.frame(ox + 60, oy + 1, 200, 32, "K", "UI_EDGE");
      pen.headline("TWO FOR FIVE", mid, oy + 6, w - 40);
      pen.text("GRILLED CHEESE ON SUMMER TOUR", mid, oy + 24, "W", {
        align: "center",
      });
    },
  };
