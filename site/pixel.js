// All the pixel art. Everything is drawn in code, so there are no pictures to load.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const COLOURS = [
  [/नील|ब्लू|आसमानी/, "#3f7fe0"], [/लाल|मैरून|रेड/, "#dc3b48"], [/हर[ाीे]|ग्रीन/, "#3fa65a"], [/पील|हल्दी/, "#f2c230"],
  [/काल|ब्लैक/, "#3b3a4c"], [/सफ़?ेद|सफ़ेद|व्हाइट/, "#f3f0e6"], [/गुलाब|पिंक/, "#f07fae"], [/नारंगी|केसर/, "#f0852d"],
  [/बैंगन|जामुन|पर्पल/, "#8a55c4"], [/भूर|ब्राउन/, "#96603a"], [/सुनहर|गोल्ड/, "#dba62e"], [/ग्रे|स्लेटी/, "#8b91a0"],
];
export const colourOf = (item) => COLOURS.find(([name]) => name.test(item))?.[1] ?? "#2fa39a";

// o outline, c cloth, d shade, w thread
const SHAPES = {
  shirt: [
    "....oo....oo....", "..ooccooooccoo..", ".occccdccdcccco.", "occcccdccdccccco", "occcccccccccccco", "occoccccwccccoco",
    "ooo.occccccco.oo", "....occcwccdo...", "....occcccccdo..", "....occcwccdo...", "....occccccdo...", "....occcwccdo...", "....occccccdo...", "....oooooooo....",
  ],
  kurta: [
    "....oo....oo....", "..ooccooooccoo..", ".occccdwwdcccco.", "occcccdwwdccccco", "occcccdwwdccccco", "occoccccccccocco",
    "occoccccccccocco", "owwoccccccccowwo", "ooooccccccccoooo", "...occcccccdo...", "...occcccccdo...", "...occcoccccdo..", "..occccocccccdo.",
    "..owwwwowwwwwwo.", "..ooooooooooooo.",
  ],
  pants: [
    "...oooooooooo...", "...owwwwwwwwo...", "...occcccccdo...", "...occcccccdo...", "...occcdcccdo...", "...occcoccccdo..", "..occcdoccccdo..",
    "..occcdo.occcdo.", "..occcdo.occcdo.", "..occcdo.occcdo.", "..occcdo.occcdo.", "..occcdo.occcdo.", "..occcdo.occcdo.", "..oooooo.oooooo.",
  ],
  skirt: [
    "....oooooooo....", "....owwwwwwo....", "....occcccdo....", "...occcccccdo...", "...occcccccdo...", "..occcdccdccdo..", "..occcdccdccdo..",
    ".occcccdccdccdo.", ".occccdcccdccdo.", "occccccdccccdcdo", "occcccdccccccddo", "owwwwwwwwwwwwwwo", "occccdccccdcccdo", "oooooooooooooooo",
  ],
};
const shapeOf = (item) =>
  /पैंट|शॉर्ट|निक्कर|पेंट|जींस|जीन्स|पजाम|पाजाम|सलवार|पतलून|निकर/.test(item) ? "pants"
  : /लहंग|साड़ी|साड़ी|स्कर्ट|फ्रॉक|घाघर|ड्रेस/.test(item) ? "skirt"
  : /कुर्त|सूट|शेरवानी|अचकन/.test(item) ? "kurta" : "shirt";

function darker(hex, by = 0.76) {
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * by).toString(16).padStart(2, "0")).join("")}`;
}

/** Draws a garment 16 squares wide. face: null, "smile", "open" or "blink". */
function drawGarment(ctx, x, y, item, face = null) {
  const cloth = colourOf(item);
  const paint = { o: "#1d1a2b", c: cloth, d: darker(cloth), w: cloth === "#f3f0e6" ? "#c9b98f" : "#ffe9b0" };
  SHAPES[shapeOf(item)].forEach((row, j) => [...row].forEach((square, i) => {
    if (!paint[square]) return;
    ctx.fillStyle = paint[square];
    ctx.fillRect(x + i, y + j, 1, 1);
  }));
  if (!face) return;
  const dot = (i, j, w, h, colour) => { ctx.fillStyle = colour; ctx.fillRect(x + i, y + j, w, h); };
  dot(5, 6, 6, 5, cloth);
  if (face === "blink") { dot(5, 7, 2, 1, "#1d1a2b"); dot(9, 7, 2, 1, "#1d1a2b"); }
  else for (const i of [5, 9]) { dot(i, 6, 2, 2, "#fff"); dot(i + 1, 7, 1, 1, "#1d1a2b"); }
  if (face === "open") { dot(7, 9, 2, 2, "#1d1a2b"); dot(7, 10, 2, 1, "#e5566a"); } else dot(7, 9, 2, 1, "#1d1a2b");
}

function sharp(canvas, width, height, scale) {
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width * scale}px`;
  canvas.style.height = `${height * scale}px`;
  return canvas.getContext("2d");
}

/** Calls draw about 12 times a second, which suits pixel art, and rests when nobody is looking. */
function animate(draw) {
  let frame = 0;
  draw(0);
  setInterval(() => { if (!document.hidden) draw(calm.matches ? 0 : ++frame); }, 83);
}

export function orderIcon(item) {
  const canvas = document.createElement("canvas");
  canvas.className = "icon";
  drawGarment(sharp(canvas, 16, 16, 3), 0, 0, item);
  return canvas;
}

/** Real Hindi letters, turned into squares. */
export async function drawTitle(canvas, text) {
  await document.fonts.ready;
  const font = '800 25px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  const measure = canvas.getContext("2d");
  measure.font = font;
  const width = Math.ceil(measure.measureText(text).width) + 6;
  const ctx = sharp(canvas, width, 38, 2);
  ctx.font = font;
  ctx.fillText(text, 2, 27);
  const picture = ctx.getImageData(0, 0, width, 38);
  const on = (x, y) => x >= 0 && y >= 0 && picture.data[(y * width + x) * 4 + 3] > 120;
  const letters = [];
  for (let y = 0; y < 38; y++) for (let x = 0; x < width; x++) if (on(x, y)) letters.push([x, y]);
  ctx.clearRect(0, 0, width, 38);
  ctx.fillStyle = "#12382f";
  letters.forEach(([x, y]) => ctx.fillRect(x + 1, y + 2, 1, 1));
  letters.forEach(([x, y]) => { ctx.fillStyle = y < 15 ? "#fff3cf" : "#ffc83d"; ctx.fillRect(x, y, 1, 1); });
}

export function startGarment(canvas, item) {
  let talking = false;
  const ctx = sharp(canvas, 26, 24, 8);
  animate((frame) => {
    ctx.clearRect(0, 0, 26, 24);
    const hop = talking && frame % 4 < 2 ? 1 : 0;
    ctx.fillStyle = "#17574a";
    ctx.fillRect(6 + hop, 21, 14 - hop * 2, 2);
    const face = talking ? (frame % 4 < 2 ? "open" : "smile") : frame % 40 > 37 ? "blink" : "smile";
    drawGarment(ctx, 5, 5 - hop, item, face);
    if (talking) {
      ctx.fillStyle = "#ffc83d";
      const reach = Math.floor(frame / 2) % 3;
      for (let i = 0; i <= reach; i++) { ctx.fillRect(22 + i, 9 - i, 1, 3 + i * 2); ctx.fillRect(3 - i, 9 - i, 1, 3 + i * 2); }
    }
  });
  return { talk: (on) => { talking = on; } };
}

const HEIGHT = 92;
const TABLE = 66;

/** The shop at the top of the page. Its rack shows the real orders. */
export function startShop(canvas) {
  let mood = "idle";
  let loud = 0;
  let rack = [];
  let ctx;
  let width;
  const waves = [];
  const arrived = new Map();

  const resize = () => {
    const edges = getComputedStyle(canvas.parentElement);
    const room = canvas.parentElement.clientWidth - parseFloat(edges.paddingLeft) - parseFloat(edges.paddingRight);
    const scale = room > 520 ? 3 : 2;
    width = Math.floor(room / scale);
    ctx = sharp(canvas, width, HEIGHT, scale);
  };
  resize();
  addEventListener("resize", resize);

  const box = (x, y, w, h, colour) => { ctx.fillStyle = colour; ctx.fillRect(Math.round(x), Math.round(y), w, h); };

  function room(frame) {
    box(0, 0, width, TABLE, "#f4cfa4");
    for (let x = 6; x < width; x += 12) box(x, 0, 1, TABLE, "#efc495");
    box(0, TABLE - 14, width, 1, "#d99f6c");
    box(0, TABLE - 13, width, 13, "#c9814f");
    // The window shows the real time of day.
    const hour = new Date().getHours();
    const night = hour < 6 || hour >= 19;
    const x = width - 34;
    box(x - 2, 28, 30, 24, "#7c4526");
    box(x, 30, 26, 20, night ? "#1c2350" : hour >= 17 ? "#ff9d5c" : "#8fd6f2");
    if (night) {
      box(x + 17, 33, 5, 5, "#fff3cf"); box(x + 16, 33, 3, 3, "#1c2350");
      [[4, 34], [10, 40], [7, 45], [20, 44]].forEach(([i, j], n) => { if ((frame >> 3) % 5 !== n) box(x + i, j, 1, 1, "#fff"); });
    } else {
      box(x + 17, 33, 5, 5, "#ffe066");
      box(x + ((frame >> 3) % 30) - 6, 41, 8, 2, "#fff"); box(x + ((frame >> 3) % 30) - 4, 40, 4, 1, "#fff");
      box(x - 8, 40, 6, 3, "#f4cfa4"); box(x + 28, 40, 6, 3, "#f4cfa4");
    }
    box(x + 12, 30, 2, 20, "#7c4526"); box(x, 39, 26, 1, "#7c4526");
  }

  function clothes(frame) {
    box(0, 5, width, 2, "#7c4526");
    box(0, 7, width, 1, "#5c3018");
    const fits = Math.floor((width - 8) / 20);
    rack.slice(0, fits).forEach((order, i) => {
      const age = frame - (arrived.get(order.number) ?? 0);
      const drop = age < 8 && !calm.matches ? -(8 - age) * 3 : 0;
      const sway = Math.floor((frame + i * 9) / 14) % 4 === 0 ? 1 : 0;
      const x = 5 + i * 20;
      box(x + 7, 6, 1, 4, "#5b6070");
      box(x + 5, 9, 6, 1, "#5b6070");
      drawGarment(ctx, x + (drop ? 0 : sway), 10 + drop, order.item);
      if (order.status === "ready") {
        box(x + 11, 20, 6, 6, "#2f9e58");
        box(x + 12, 23, 1, 1, "#fff"); box(x + 13, 24, 1, 1, "#fff"); box(x + 14, 22, 1, 2, "#fff"); box(x + 15, 21, 1, 1, "#fff");
      }
    });
  }

  function tailor(frame) {
    const x = Math.floor(width / 2) + 20;
    const y = TABLE - 14 + (frame % 24 < 12 ? 0 : 1);
    const hair = "#2b1b2e";
    const skin = "#b8713f";
    box(x - 4, y - 24, 8, 4, hair); box(x - 3, y - 25, 6, 1, hair); box(x + 4, y - 23, 2, 2, "#ff8fae");
    box(x - 7, y - 20, 14, 13, hair);
    box(x - 5, y - 17, 10, 11, skin); box(x - 2, y - 6, 4, 2, "#9c5b30");
    box(x - 5, y - 17, 3, 1, hair); box(x + 2, y - 17, 3, 1, hair);
    box(x, y - 15, 1, 1, "#e5394f");
    const down = mood === "thinking" ? 1 : 0;
    if (frame % 38 > 35) { box(x - 4, y - 12, 2, 1, hair); box(x + 2, y - 12, 2, 1, hair); }
    else { box(x - 3, y - 13 + down, 1, 2, hair); box(x + 2, y - 13 + down, 1, 2, hair); }
    box(x - 6, y - 10, 1, 2, "#ffc83d"); box(x + 5, y - 10, 1, 2, "#ffc83d");
    if (mood === "speaking" && frame % 4 < 2) { box(x - 1, y - 10, 3, 3, "#5d1c24"); box(x - 1, y - 8, 3, 1, "#e5566a"); }
    else { box(x - 1, y - 9, 3, 1, "#7d2b2b"); if (mood !== "thinking") { box(x - 2, y - 10, 1, 1, "#7d2b2b"); box(x + 2, y - 10, 1, 1, "#7d2b2b"); } }
    box(x - 9, y - 4, 18, 20, "#c2314f"); box(x - 9, y - 4, 2, 20, "#9d2440"); box(x - 2, y - 4, 4, 2, skin);
    for (const [i, length] of [[-5, 13], [3, 10]]) {
      box(x + i, y - 4, 2, length, "#ffd84d");
      for (let j = 1; j < length; j += 3) box(x + i, y - 4 + j, 1, 1, "#5c3018");
    }
    // One hand feeds the cloth, the other goes to her ear while she listens.
    const push = mood === "thinking" ? frame % 3 : 0;
    box(x - 17 + push, y + 8, 10, 4, "#c2314f"); box(x - 20 + push, y + 8, 4, 4, skin);
    if (mood === "listening") {
      box(x + 9, y - 6, 4, 9, "#c2314f"); box(x + 7, y - 13, 4, 7, skin);
      const ring = Math.floor(frame / 3) % 3;
      for (let i = 0; i <= ring; i++) box(x + 14 + i * 3, y - 12 - i, 1, 5 + i * 2, "#e5394f");
    } else box(x + 8, y + 2, 4, 12, "#c2314f");
  }

  function machine(frame) {
    const x = Math.floor(width / 2) - 24;
    const y = TABLE;
    const speed = mood === "thinking" ? 1 : mood === "idle" ? 6 : 3;
    const beat = Math.floor(frame / speed);
    const metal = "#2a2b3a";
    box(x - 16, y - 4, 34, 4, metal); box(x - 16, y - 4, 34, 1, "#454760");
    box(x - 13, y - 22, 28, 6, metal); box(x - 13, y - 22, 28, 1, "#454760");
    box(x + 8, y - 16, 7, 12, metal); box(x - 13, y - 22, 7, 13, metal);
    box(x - 3, y - 20, 9, 1, "#ffc83d"); box(x - 1, y - 18, 5, 1, "#ffc83d");
    box(x + 15, y - 22, 3, 9, "#8b91a0"); box(x + 15, y - 22 + (beat % 4) * 2, 3, 2, "#e3e6ee");
    box(x + 2, y - 26, 4, 4, "#e5394f"); box(x + 1, y - 27, 6, 1, "#ffe9b0"); box(x + 1, y - 23, 6, 1, "#ffe9b0");
    box(x - 8, y - 25, 10, 1, "#e5394f"); box(x - 9, y - 25, 1, 12, "#e5394f");
    const down = beat % 2 ? 2 : 0;
    box(x - 10, y - 9, 1, 3 + down, "#e3e6ee");
    // The cloth on the machine is her newest order.
    const newest = rack.reduce((a, b) => (b.number > (a?.number ?? 0) ? b : a), null);
    const cloth = colourOf(newest?.item ?? "");
    box(x - 38, y - 6, 44, 2, cloth); box(x - 38, y - 4, 22, 6, cloth); box(x - 38, y + 1, 22, 1, darker(cloth));
    for (let i = beat % 4; i < 27; i += 4) box(x - 38 + 27 - i, y - 6, 2, 1, "#fff3cf");
  }

  function front(frame) {
    box(0, TABLE, width, 3, "#a65c30"); box(0, TABLE, width, 1, "#c9814f");
    box(0, TABLE + 3, width, HEIGHT - TABLE - 3, "#7c4526");
    for (let x = -((frame >> 9) % 2); x < width; x += 26) box(x, TABLE + 3, 1, HEIGHT, "#6a381d");
    // A thread that moves with the voice.
    waves.push(mood === "listening" ? loud : mood === "speaking" ? 0.25 + 0.3 * Math.abs(Math.sin(frame * 0.9)) : 0);
    while (waves.length > width) waves.shift();
    const middle = TABLE + 14;
    let last = middle;
    for (let x = 0; x < width; x++) {
      const strength = waves[waves.length - 1 - Math.floor(Math.abs(x - width / 2) / 4)] ?? 0;
      const at = Math.round(middle + Math.sin(x * 0.55 + frame * 0.8) * Math.min(9, strength * 14));
      box(x, Math.min(at, last), 1, Math.max(1, Math.abs(at - last)), "#ffc83d");
      last = at;
    }
  }

  let now = 0;
  animate((frame) => {
    now = frame;
    room(frame); clothes(frame); tailor(frame); machine(frame); front(frame);
  });

  let first = true;
  return {
    mood: (next) => { mood = next; if (next !== "listening") loud = 0; },
    loudness: (value) => { loud = value; },
    orders: (list) => {
      list.forEach(({ number }) => { if (!arrived.has(number)) arrived.set(number, first ? -99 : now); });
      first = false;
      rack = list.filter((order) => order.status !== "delivered" && order.status !== "cancelled");
    },
  };
}
