import {
  changeOrders, cleanDraft, dayOf, describeNow, describeOrders, dueReminders, groupByDay, isHere, isLate, isSomeoneElse, isYes, LISTS, namesAnother, onlyNewGarments, ordersFrom, owed, readBack, sayDue, sayReminder, workerSaid,
  readStamp, sayDay, sayTime, stampOf,
} from "/book.js";
import { linesFrom, ordersFromLines } from "/notebook.js";
import { drawTitle, orderIcon, startShop } from "/pixel.js";
import { qrSvg } from "/qr.js";
import { newKey, packTag } from "/tagdata.js";
import { HINDI_EXAMPLES, SCREEN } from "/words.js";
import { hush, listen, post, speak } from "/voice.js";

const $ = (id) => document.getElementById(id);
const saved = JSON.parse(localStorage.getItem("awaaz-khata") ?? "null") ?? { orders: [], next: 1 };
let { orders, next } = saved;
let draft = null;
let undo = null;
let openTags = []; // Numbers of the orders whose tags are on the screen.
let listening = null;
let busy = false;
let earlier = [];
let list = "open";
let by = localStorage.getItem("awaaz-khata-by") === "due" ? "due" : "taken";
const opened = new Set(); // Orders whose full record is unfolded.
const shop = startShop($("shop"));
let language = localStorage.getItem("awaaz-khata-language") === "hi" ? "hi" : "en";
let text = SCREEN[language];

// Orders are kept as they were said, in Hindi, because the voice and the tags need that.
// This remembers how each piece is written in English.
const ENGLISH = "awaaz-khata-english-5";
const english = JSON.parse(localStorage.getItem(ENGLISH) ?? "{}");
const asked = new Set();
const written = (hindi) => (language === "en" ? english[hindi] ?? hindi : hindi);

async function learnEnglish() {
  const pieces = [{ kind: "name", text: draft?.customer }, ...[...(draft?.garments ?? []), ...orders].flatMap(({ customer, item, work, notes = [] }) => [
    { kind: "name", text: customer }, { kind: "item", text: item }, ...work.map((job) => ({ kind: "work", text: job })),
    ...notes.map(({ hindi }) => ({ kind: "work", text: hindi })),
  ])];
  const lines = [...new Map(pieces.map((piece) => [piece.text, piece])).values()]
    .filter(({ text: hindi }) => hindi && !english[hindi] && !asked.has(hindi)).slice(0, 12);
  if (language !== "en" || !lines.length) return;
  lines.forEach((line) => asked.add(line.text));
  try {
    const result = await post("/api/translate", { lines, language: "en-IN" });
    // If it looks wrong, keep the Hindi. A wrong inch is worse than a foreign word.
    lines.forEach((line, i) => { english[line.text] = result.sure[i] ? result.lines[i] : line.text; });
    localStorage.setItem(ENGLISH, JSON.stringify(english));
    show();
  } catch (error) {
    console.warn("Could not write it in English", error);
    setTimeout(() => lines.forEach((line) => asked.delete(line.text)), 20_000);
  }
}

function chooseLanguage(next) {
  language = next;
  text = SCREEN[next];
  localStorage.setItem("awaaz-khata-language", next);
  document.documentElement.lang = next;
  document.title = text.title;
  drawTitle($("title"), text.title);
  document.querySelectorAll("#screen-language button").forEach((one) => one.classList.toggle("main", one.dataset.language === next));
  $("said").textContent = text.hint;
  $("how").textContent = `▶ ${text.how}`;
  if (!busy) micLooks(text.talk);
  showPhoto();
  show();
  showHistory();
}
$("screen-language").addEventListener("click", (event) => {
  const next = event.target.dataset.language;
  if (next) chooseLanguage(next);
});
$("how").addEventListener("click", () => { location.href = "/how#play"; });
const announced = new Set();

// The same book may be open in two tabs. Without this, the older one would wipe the newer orders.
addEventListener("storage", (event) => {
  if (event.key !== "awaaz-khata") return;
  ({ orders, next } = JSON.parse(event.newValue ?? '{"orders":[],"next":1}'));
  undo = null;
  show();
});

function save() {
  localStorage.setItem("awaaz-khata", JSON.stringify({ orders, next }));
}

function el(tag, options = {}, ...children) {
  const { click, ...props } = options;
  const node = Object.assign(document.createElement(tag), props);
  if (click) node.addEventListener("click", click);
  node.append(...children.filter(Boolean));
  return node;
}
const button = (name, click, main) => el("button", { textContent: name, click, className: main ? "main" : "" });

async function tell(reply) {
  $("said").textContent = reply;
  try {
    await speak(reply, "hi-IN", () => shop.mood("speaking"));
  } catch (error) { console.warn("Could not speak", error); }
  if (!busy) shop.mood("idle");
}

// What each decision does

const finishFirst = () => `पहले ${draft.customer} का ऑर्डर पूरा कर लें। उसे लिख लूँ?`;

function writeOrder(details, heard) {
  if (isSomeoneElse(details, draft, heard)) return finishFirst();
  draft = cleanDraft(onlyNewGarments(details, orders, draft, heard), new Date(), heard, draft);
  openTags = [];
  if (!draft.customer || !draft.garments.length) {
    const missing = draft.customer ? "कौन सा कपड़ा है?" : "किसका कपड़ा है?";
    show();
    return missing;
  }
  show();
  return readBack(draft, new Date());
}

function saveDraft() {
  if (!draft?.customer || !draft.garments.length) return "अभी कुछ लिखने को नहीं है।";
  const fresh = ordersFrom(draft, next).map((order) => ({ ...order, key: newKey() }));
  const later = /price|split/.test(draft.unclear?.what) ? " बाकी दाम बाद में बता दीजिए।" : "";
  list = "open";
  orders = [...orders, ...fresh];
  openTags = fresh.filter(({ work }) => work.length).map(({ number }) => number);
  next += fresh.length;
  draft = null;
  undo = null;
  save();
  show();
  if (fresh[0].remindAt && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  if (openTags.length > 1) return `लिख लिया। हर कपड़े पर उसका अपना टैग लगा दीजिए।${later}`;
  return (openTags.length ? "लिख लिया। यह टैग कपड़े पर लगा दीजिए।" : "लिख लिया।") + later;
}

function dropDraft() {
  draft = null;
  show();
  return "ठीक है, नहीं लिखा।";
}

function change(details, heard) {
  const { orders: changed, said, ask } = changeOrders(orders, details, new Date(), heard);
  if (ask) return ask;
  undo = orders;
  orders = changed;
  openTags = openTags.filter((number) => orders.some((order) => order.number === number && isHere(order)));
  details.numbers.forEach((number) => announced.delete(Number(number)));
  save();
  show();
  return said;
}

function act({ action, details }, heard) {
  if (action === "ask_garment") return namesAnother(draft, heard) ? finishFirst() : "कौन सा कपड़ा है और क्या काम है? फिर से बताइए।";
  switch (action) {
    case "write_order": return writeOrder(details, heard);
    case "save_draft": return saveDraft();
    case "drop_draft": return dropDraft();
    case "change_order": return change(details, heard);
    default: return details.text || "मैं समझी नहीं, फिर से बोलिए।";
  }
}

async function handle(words) {
  $("said").textContent = `${text.you}: ${words}`;
  const now = new Date();
  // The model needs the draft's details, not the record of how they were said.
  const { takenAt, heard, unclear, ...details } = draft ?? {};
  const decision = draft && isYes(words) ? { action: "save_draft", details: {} } : await post("/api/understand", {
    words, now: describeNow(now), orders: describeOrders(orders, now), draft: draft ? JSON.stringify(details) : "", earlier,
  });
  const reply = act(decision, words);
  keepForTesting(words, decision, reply);
  earlier = [...earlier, { who: "tailor", said: words }, { who: "book", said: reply }].slice(-6);
  return reply;
}

// While testing on this computer: what was heard, what was decided and what was answered.
const TESTING = location.hostname === "localhost";
const TURNS = "awaaz-khata-testing";
const turnsKept = () => JSON.parse(localStorage.getItem(TURNS) ?? "[]");

function keepForTesting(heard, { action, details }, reply) {
  if (!TESTING) return;
  localStorage.setItem(TURNS, JSON.stringify([{ at: stampOf(new Date()), heard, action, details, reply }, ...turnsKept()].slice(0, 40)));
  showHistory();
}

function showHistory() {
  if (!TESTING || !turnsKept().length) return;
  const wasOpen = $("history").querySelector("details")?.open ?? false;
  $("history").replaceChildren(el("details", { open: wasOpen },
    el("summary", { textContent: text.testing }),
    ...turnsKept().map((one) => el("div", { className: "turn" },
      el("div", { textContent: `${text.heard}: ${one.heard}` }),
      el("code", { textContent: `${one.action} ${JSON.stringify(one.details)}` }),
      el("div", { textContent: `${text.reply}: ${one.reply}` })))));
}

// Talking

function micLooks(name, on) {
  $("mic").classList.toggle("on", Boolean(on));
  $("mic").querySelector("span").textContent = name;
  $("mic").style.setProperty("--loud", 0);
}

$("mic").addEventListener("click", async () => {
  if (listening) return listening.stop();
  if (busy) return;
  busy = true;
  hush();
  let reply;
  try {
    listening = await listen((loudness) => { $("mic").style.setProperty("--loud", loudness); shop.loudness(loudness); });
    shop.mood("listening");
    micLooks(text.listening, true);
    const sound = await listening.sound;
    listening = null;
    micLooks(text.thinking);
    shop.mood("thinking");
    const words = sound && (await post("/api/hear", sound)).words;
    reply = words ? await handle(words) : "कुछ सुनाई नहीं दिया। बटन दबाकर फिर से बोलिए।";
  } catch (error) {
    console.warn(error);
    reply = whatWentWrong(error);
  } finally {
    listening = null;
    busy = false;
    micLooks(text.talk);
    shop.mood("idle");
  }
  await tell(reply);
});

// Photos of old notebook pages

let lines = []; // Read from the photo and not saved yet.

/** A phone's photo is several megabytes. This is large enough to read and quick to send. */
async function smaller(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1_800 / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: picture.width * scale, height: picture.height * scale });
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/jpeg", 0.85));
}

async function readPage(getFile) {
  if (busy) return;
  busy = true;
  hush();
  shop.mood("thinking");
  $("photo").querySelectorAll("button").forEach((one) => { one.disabled = true; });
  $("said").textContent = text.reading;
  let reply;
  try {
    const { rows } = await post("/api/page", await smaller(await getFile()));
    lines = linesFrom(rows, orders, new Date());
    reply = lines.length ? `${lines.length} ऑर्डर मिले। एक बार देख लीजिए, फिर लिख लूँगी।` : "इस फ़ोटो में ऑर्डर नहीं मिले। पन्ने का साफ़ फ़ोटो लीजिए।";
  } catch (error) {
    console.warn(error);
    reply = error.status === 429 ? text.limit : "पन्ना पढ़ा नहीं गया। फिर से फ़ोटो लीजिए।";
  }
  busy = false;
  shop.mood("idle");
  showPhoto();
  if (lines.length) $("photo").scrollIntoView({ behavior: "smooth" });
  await tell(reply);
}

function lineBox(line) {
  const cell = (name, type = "text") => {
    const input = el("input", { type, value: line[name] || "", className: line.check.includes(name) ? "check" : "" });
    if (type === "number") Object.assign(input, { min: 0, inputMode: "numeric" });
    input.addEventListener("input", () => { line[name] = type === "number" ? Number(input.value) : input.value; input.className = ""; });
    return el("label", { className: name }, text.cell[name], input);
  };
  const tick = el("input", { type: "checkbox", checked: line.wanted ??= !line.already });
  tick.setAttribute("aria-label", `${line.customer} ${line.item}`);
  const box = el("article", { className: "label line" }, tick, cell("customer"), cell("item"), cell("work"), cell("price", "number"), cell("paid", "number"), cell("due", "date"),
    line.already && el("p", { className: "ask", textContent: text.already }));
  const mark = () => { line.wanted = tick.checked; box.classList.toggle("unwanted", !tick.checked); };
  tick.addEventListener("change", () => { mark(); countLines(); });
  mark();
  return box;
}

const countLines = () => {
  const wanted = lines.filter((line) => line.wanted).length;
  $("save-page").textContent = text.savePage(wanted);
  $("save-page").disabled = !wanted;
};

function saveLines() {
  const fresh = ordersFromLines(lines.filter(({ wanted }) => wanted), next, new Date(), newKey);
  if (!fresh.length) return "किसका कपड़ा है और कौन सा, यह लिख दीजिए।";
  undo = orders;
  orders = [...orders, ...fresh];
  next += fresh.length;
  list = "open";
  lines = [];
  save();
  showPhoto();
  show();
  return `${fresh.length} ऑर्डर लिख लिए।`;
}

function showPhoto() {
  if (lines.length) {
    $("photo").replaceChildren(el("h2", { textContent: text.fromPage(lines.length) }), el("p", { className: "nothing", textContent: text.checkPage }), ...lines.map(lineBox),
      el("div", { className: "row" }, el("button", { id: "save-page", className: "main", click: press(saveLines) }), button(text.dropIt, () => { lines = []; showPhoto(); })));
    return countLines();
  }
  const picker = el("input", { type: "file", accept: "image/*", hidden: true });
  picker.addEventListener("change", () => picker.files[0] && readPage(async () => picker.files[0]));
  $("photo").replaceChildren(el("div", { className: "row" }, button(text.photo, () => picker.click()),
    button(text.sample, () => readPage(async () => (await fetch("/sample-page.jpg")).blob()))), picker);
}

function whatWentWrong(error) {
  if (error.name === "NotAllowedError") return "माइक बंद है। ब्राउज़र में माइक की इजाज़त दीजिए।";
  if (error.status === 429) return text.limit;
  return "अभी बात नहीं हो पाई। इंटरनेट देखकर फिर से बोलिए।";
}

// For trying the app without a microphone.
async function tryExample(words) {
  if (busy) return;
  busy = true;
  shop.mood("thinking");
  let reply;
  try { reply = await handle(words); } catch (error) { console.warn(error); reply = whatWentWrong(error); }
  busy = false;
  await tell(reply);
}

// The screen

const sayWhen = (stamp, now) => {
  const date = readStamp(stamp);
  return date ? `${sayDay(dayOf(date), now, language)}, ${sayTime(date, language)}` : "";
};

/** One line for each thing worth knowing, always in the same order. */
function details(order, now) {
  const late = isLate(order, now);
  const rows = [
    ["taken", sayWhen(order.takenAt, now)],
    ["work", order.work.length && el("ul", {}, ...order.work.map((job) => el("li", { textContent: written(job) })))],
    ["due", (order.due || order.dueTime) && el("span", {
      className: late ? "late" : "",
      textContent: `${sayDue(order, now, language)}${order.place === "home" ? `, ${text.toHome}` : ""}${late ? ` (${text.late})` : ""}`,
    })],
    ["money", order.price && el("span", {}, order.paid ? `${text.money(order.price, order.paid)}${order.status === "cancelled" ? "" : ", "}` : "",
      el("b", { textContent: order.status === "cancelled" ? (order.paid ? "" : `₹${order.price}`) : owed(order) ? text.owed(owed(order)) : text.paidUp }))],
    ["remind", sayWhen(order.remindAt, now)],
  ];
  return el("dl", {}, ...rows.filter(([, value]) => value)
    .flatMap(([name, value]) => [el("dt", { textContent: text.row[name] }), el("dd", {}, value)]));
}

/** What was said and everything that happened since, with times. */
function record(order, now) {
  if (!order.takenAt && !order.log) return "";
  const shown = ({ what, value }) => text.log[what](
    what === "due" ? sayDay(value, now, language) : what === "remind" ? sayWhen(value, now) : what === "time" ? sayDue({ dueTime: value }, now, language) : what === "work" ? value.map(written).join(", ") : value);
  const steps = [...(order.takenAt ? [{ at: order.takenAt, what: "taken" }] : []), ...(order.log ?? [])];
  const box = el("details", { className: "record", open: opened.has(order.number) },
    el("summary", { textContent: text.history }),
    order.heard?.length && el("p", { className: "soft", textContent: text.youSaid }),
    ...(order.heard ?? []).map((words) => el("blockquote", { lang: "hi", textContent: words })),
    el("ol", {}, ...steps.map((step) => el("li", {}, el("time", { textContent: sayWhen(step.at, now) }), shown(step)))));
  box.addEventListener("toggle", () => (box.open ? opened.add(order.number) : opened.delete(order.number)));
  return box;
}

function label(order, now, { extra = [], className = "" } = {}) {
  const status = { stitching: text.stitching, ready: text.ready, delivered: text.givenAway, cancelled: text.removed }[order.status];
  return el("article", { className: `label ${className}` },
    orderIcon(order.item),
    el("h3", {}, `${written(order.customer) || text.whose}: ${written(order.item) || text.whichCloth}`,
      order.number && el("span", { className: "number", textContent: order.number })),
    status && el("p", { className: `status ${order.status}`, textContent: status }),
    details(order, now), ...extra);
}

const press = (work) => () => tell(work());

function showReminder(order, now) {
  const later = () => {
    const at = stampOf(new Date(Date.now() + 10 * 60_000));
    orders = orders.map((one) => (one === order ? { ...one, remindAt: at } : one));
    announced.delete(order.number);
    save();
    show();
    return "ठीक है, 10 मिनट बाद याद दिलाऊँगी।";
  };
  const picker = el("input", { type: "datetime-local", hidden: true, min: stampOf(now).replace(" ", "T") });
  picker.setAttribute("aria-label", text.newTimeLabel);
  picker.addEventListener("change", () => {
    if (readStamp(picker.value) > new Date()) tell(change({ numbers: [order.number], remind_at: picker.value }));
  });
  return label(order, now, {
    className: "now",
    extra: [el("div", { className: "row" },
      button(order.place === "home" ? text.delivered : text.handedOver, press(() => change({ numbers: [order.number], status: "delivered" })), true),
      button(text.later, press(later)),
      button(text.newTime, () => { picker.hidden = false; picker.focus(); }),
    ), picker],
  });
}

async function tagSheet(order) {
  // On this computer's own address a phone could not open the tag, so use the Wi-Fi address if there is one.
  const local = location.hostname === "localhost";
  const address = local ? (await (await fetch("/api/address")).json()).address : "";
  const link = `${address || location.origin}/tag#${await packTag(order)}`;
  const code = el("div");
  code.innerHTML = qrSvg(link);
  const sheet = el("article", { className: "label sheet" },
    el("h2", { textContent: `${text.tag} ${order.number}: ${written(order.item)}` }),
    code,
    el("p", { className: "soft", textContent: text.tagHelp }),
    el("div", { className: "row" },
      button(text.print, () => {
        document.querySelectorAll(".sheet").forEach((one) => one.classList.toggle("printing", one === sheet));
        print();
      }, true),
      button(text.open, () => open(link, "_blank")),
      button(text.close, () => { openTags = openTags.filter((number) => number !== order.number); show(); })));
  return sheet;
}

let drawing = 0;
async function showTags() {
  const mine = ++drawing;
  const sheets = await Promise.all(orders.filter(({ number }) => openTags.includes(number)).map(tagSheet));
  if (mine === drawing) $("sheet").replaceChildren(...sheets);
}

/** The same question the voice asks, in the language of the screen. */
function question({ garments, unclear: { what, item, job, total } }) {
  const which = garments.length > 1 ? `${written(item)}: ` : "";
  return { work: () => which + text.whatWork, size: () => `${which}${written(job)}: ${text.howManyInches}`,
    price: () => which + text.whatPrice, split: () => text.split(total) }[what]();
}

/** The unsaved order: one customer, any number of garments, and what they share. */
function draftLabel(now) {
  const all = draft.garments.reduce((sum, { price }) => sum + price, 0);
  const several = draft.garments.length > 1;
  return el("article", { className: "label" },
    el("h3", { textContent: `${written(draft.customer) || text.whose}${several ? `: ${text.garments(draft.garments.length)}` : ""}` }),
    ...(draft.garments.length ? draft.garments : [{ item: "", work: [], price: 0 }]).map(({ item, work, price, ready }) =>
      el("div", { className: "garment" }, orderIcon(item),
        el("h4", {}, written(item) || text.whichCloth, price && el("b", { textContent: `₹${price}` })),
        ready ? el("p", { className: "status ready", textContent: text.ready })
          : work.length && el("ul", {}, ...work.map((job) => el("li", { textContent: written(job) }))))),
    details({ ...draft, work: [], price: all || draft.total }, now),
    draft.unclear && el("p", { className: "ask", textContent: question(draft) }),
    el("div", { className: "row" }, button(text.saveIt, press(saveDraft), true), button(text.dropIt, press(dropDraft))));
}

function show() {
  learnEnglish();
  const now = new Date();
  const reminders = dueReminders(orders, now);
  $("reminders").replaceChildren(...(reminders.length ? [el("h2", { textContent: text.doNow })] : []),
    ...reminders.map((order) => showReminder(order, now)));

  $("draft").replaceChildren(...(draft ? [el("h2", { textContent: text.isThisRight }), draftLabel(now)] : []));
  showTags();

  const active = orders.filter(LISTS.open);
  const today = active.filter((order) => order.due === dayOf(now) && isHere(order)).length;
  const total = active.reduce((sum, order) => sum + owed(order), 0);
  $("summary").textContent = active.length
    ? [text.count(active.length), today && text.today(today), total && text.owed(total)].filter(Boolean).join(", ")
    : text.tagline;
  shop.orders(active);
  $("how").classList.toggle("main", !orders.length && !draft);
  $("examples").replaceChildren(...(orders.length || draft ? [] : [
    el("p", { textContent: text.tryOne }),
    ...text.examples.map((shown, i) => button(shown, () => tryExample(HINDI_EXAMPLES[i]))),
  ]));
  $("orders").replaceChildren(
    ...(undo ? [el("div", { className: "row" }, button(text.undo, press(() => {
      orders = undo; undo = null; save(); show(); return "वापस पहले जैसा कर दिया।";
    })))] : []),
    ...(orders.length ? [el("h2", { textContent: text.orders }), choices(), ...days(now)] : []));
}

/** Which orders to show, and which day to put them under. */
function choices() {
  const choice = (name, on, click) => {
    const node = button(name, click, on);
    node.setAttribute("aria-pressed", on);
    return node;
  };
  const group = (name, className, ...children) => {
    const node = el("div", { className }, ...children);
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", name);
    return node;
  };
  return el("div", { className: "choices" },
    group(text.which, "lists", ...Object.entries(LISTS).filter(([name, fits]) => name !== "removed" || list === name || orders.some(fits)).map(([name, fits]) =>
      choice(`${text.lists[name]} ${orders.filter(fits).length}`, list === name, () => { list = name; show(); }))),
    group(text.arrange, "by", ...["taken", "due"].map((name) => choice(text.by[name], by === name, () => {
      by = name;
      localStorage.setItem("awaaz-khata-by", name);
      show();
    }))));
}

function days(now) {
  const shown = orders.filter(LISTS[list]);
  if (!shown.length) return [el("p", { className: "nothing", textContent: text.nothing })];
  return groupByDay(shown, by, now).map(({ day, orders: those }) => {
    const total = those.reduce((sum, order) => sum + owed(order), 0);
    const name = day === "late" ? text.lateGroup : day ? sayDay(day, now, language) : text.noDay[by];
    return el("section", { className: "day" },
      el("h3", {}, name, el("small", { textContent: [text.count(those.length), total && text.owed(total)].filter(Boolean).join(", ") })),
      ...[...Map.groupBy(those, (order) => order.customer)].flatMap(([customer, theirs]) => {
        const cards = theirs.map((order) => savedOrder(order, now));
        if (theirs.length < 2) return cards;
        const due = theirs.reduce((sum, order) => sum + owed(order), 0);
        return el("section", { className: "customer" },
          el("h4", {}, `${written(customer)}: ${text.garments(theirs.length)}`, due && el("b", { textContent: text.owed(due) })), ...cards);
      }));
  });
}

function savedOrder(order, now) {
  const openIt = () => {
    openTags = [order.number];
    orders = orders.map((one) => (one.number === order.number ? { ...one, tagOld: false, key: one.key ?? newKey() } : one));
    save(); show();
    $("sheet").scrollIntoView({ behavior: "smooth" });
  };
  const move = (status) => press(() => change({ numbers: [order.number], status }));
  return label(order, now, {
    extra: [
      ...(order.notes ?? []).map(({ at, hindi }) => el("p", { className: "said" }, el("b", { textContent: `${text.workerSaid}: ` }), written(hindi), " ",
        el("small", { className: "soft", textContent: sayWhen(at, now) }))),
      order.tagOld && el("p", { className: "ask", textContent: text.tagOld }),
      isHere(order) && el("div", { className: "row" },
        order.work.length && button(text.showTag, openIt),
        order.status === "ready"
          ? button(order.place === "home" ? text.delivered : text.handedOver, move("delivered"))
          : button(text.markReady, move("ready")),
        button(text.remove, move("cancelled"))),
      order.status === "cancelled" && el("div", { className: "row" }, button(text.bringBack, move("stitching"))),
      record(order, now),
    ],
  });
}

function checkReminders() {
  const fresh = dueReminders(orders, new Date()).filter((order) => !announced.has(order.number));
  if (!fresh.length || busy) return;
  fresh.forEach((order) => announced.add(order.number));
  show();
  const reminder = fresh.map((order) => sayReminder(order, new Date())).join(" ");
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(text.title, { body: `${text.reminder}: ${fresh.map((order) => [written(order.customer), written(order.item), sayDue(order, new Date(), language)].filter(Boolean).join(", ")).join("; ")}` });
  }
  tell(reminder);
}

// Workers answer through the tags. Asking often keeps it lively, but a page left open all day must not use up the server.
const HEARD = "awaaz-khata-heard";
let touchedAt = Date.now();
let askedAt = 0;
["pointerdown", "keydown", "visibilitychange"].forEach((event) => addEventListener(event, () => { touchedAt = Date.now(); }, true));

async function checkWorkers() {
  const wait = Date.now() - touchedAt < 10 * 60_000 ? 5_000 : 60_000;
  const keys = orders.filter((order) => order.key && isHere(order)).slice(-80).map(({ key }) => key);
  if (document.hidden || busy || !keys.length || Date.now() - askedAt < wait) return;
  askedAt = Date.now();
  const { notes } = await post("/api/notes", { keys, after: Number(localStorage.getItem(HEARD) ?? 0) });
  if (!notes.length || busy) return; // While the tailor is speaking, leave it for the next time.
  localStorage.setItem(HEARD, notes.at(-1).id);
  const news = [];
  for (const note of notes) {
    const result = workerSaid(orders, note, new Date());
    orders = result.orders;
    if (result.said) news.push(result.said);
  }
  if (!news.length) return;
  undo = null; // Undoing would bring back a book from before the worker spoke.
  save();
  show();
  await tell(news.join(" "));
}

chooseLanguage(language);
setInterval(() => checkWorkers().catch((error) => console.warn("Could not ask what the workers said", error)), 1_000);
setInterval(checkReminders, 5_000);
checkReminders();
