import {
  changeOrder, cleanDraft, dayOf, describeNow, describeOrders, dueReminders, owed, readBack, readDay, readStamp,
  sayDay, sayTime, stampOf,
} from "/book.js";
import { drawTitle, orderIcon, startShop } from "/pixel.js";
import { qrSvg } from "/qr.js";
import { packTag } from "/tagdata.js";
import { HINDI_EXAMPLES, SCREEN } from "/words.js";
import { hush, listen, post, speak } from "/voice.js";

const $ = (id) => document.getElementById(id);
const saved = JSON.parse(localStorage.getItem("awaaz-khata") ?? "null") ?? { orders: [], next: 1 };
let { orders, next } = saved;
let draft = null;
let undo = null;
let openTag = null;
let listening = null;
let busy = false;
let earlier = [];
const shop = startShop($("shop"));
let language = localStorage.getItem("awaaz-khata-language") === "hi" ? "hi" : "en";
let text = SCREEN[language];

// Orders are kept as they were said, in Hindi, because the voice and the tags need that.
// This remembers how each piece is written in English.
const ENGLISH = "awaaz-khata-english-2";
const english = JSON.parse(localStorage.getItem(ENGLISH) ?? "{}");
const asked = new Set();
const written = (hindi) => (language === "en" ? english[hindi] ?? hindi : hindi);

async function learnEnglish() {
  const pieces = [draft, ...orders].filter(Boolean).flatMap(({ customer, item, work }) => [
    { kind: "name", text: customer }, { kind: "item", text: item }, ...work.map((job) => ({ kind: "work", text: job })),
  ]);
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

function writeOrder(details, heard) {
  draft = cleanDraft(details, new Date(), heard, draft);
  openTag = null;
  if (!draft.customer || !draft.item) {
    const missing = draft.customer ? "कौन सा कपड़ा है?" : "किसका कपड़ा है?";
    show();
    return missing;
  }
  show();
  return readBack(draft, new Date());
}

function saveDraft() {
  if (!draft?.customer || !draft.item) return "अभी कुछ लिखने को नहीं है।";
  const { unclear, ...order } = draft;
  orders = [...orders, { ...order, number: next, status: "stitching" }];
  openTag = order.work.length ? next : null;
  next++;
  draft = null;
  undo = null;
  save();
  show();
  if (order.remindAt && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  return openTag ? "लिख लिया। यह टैग कपड़े पर लगा दीजिए।" : "लिख लिया।";
}

function dropDraft() {
  draft = null;
  show();
  return "ठीक है, नहीं लिखा।";
}

function change(details, heard) {
  const order = orders.find((one) => one.number === Number(details.number));
  if (!order) return "वह ऑर्डर नहीं मिला। किसका है?";
  const { order: changed, said, ask } = changeOrder(order, details, new Date(), heard);
  if (ask) return ask;
  if (!said.length) return "क्या बदलना है, फिर से बताइए।";
  undo = orders;
  orders = orders.map((one) => (one === order ? changed : one));
  announced.delete(order.number);
  save();
  show();
  return `${order.customer}, ${order.item}: ${said.join(", ")}।`;
}

function act({ action, details }, heard) {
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
  const decision = await post("/api/understand", {
    words, now: describeNow(now), orders: describeOrders(orders, now), draft: draft ? JSON.stringify(draft) : "", earlier,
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

function whatWentWrong(error) {
  if (error.name === "NotAllowedError") return "माइक बंद है। ब्राउज़र में माइक की इजाज़त दीजिए।";
  if (error.status === 429) return "आज के लिए इतना ही। कल फिर से बात करेंगे।";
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

function facts(order, now) {
  const late = order.due && order.status !== "delivered" && order.due < dayOf(now);
  const remind = readStamp(order.remindAt);
  return el("div", { className: "facts" },
    order.status && order.status !== "stitching" && el("span", { className: "ready", textContent: order.status === "ready" ? text.ready : text.givenAway }),
    order.due && el("span", {
      className: late ? "late" : "",
      textContent: `${sayDay(order.due, now, language)}${order.place === "home" ? `, ${text.toHome}` : ""}${late ? ` (${text.late})` : ""}`,
    }),
    order.price ? el("span", { textContent: owed(order) ? text.owed(owed(order)) : text.paidUp }) : "",
    remind && el("span", { textContent: `${text.remind}: ${sayDay(dayOf(remind), now, language)}, ${sayTime(remind, language)}` }),
  );
}

function label(order, now, { extra = [], className = "" } = {}) {
  return el("article", { className: `label ${className}` },
    orderIcon(order.item),
    el("h3", {}, `${written(order.customer) || text.whose}: ${written(order.item) || text.whichCloth}`,
      order.number && el("span", { className: "number", textContent: order.number })),
    order.work.length && el("ul", {}, ...order.work.map((job) => el("li", { textContent: written(job) }))),
    facts(order, now), ...extra);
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
    if (readStamp(picker.value) > new Date()) tell(change({ number: order.number, remind_at: picker.value }));
  });
  return label(order, now, {
    className: "now",
    extra: [el("div", { className: "row" },
      button(order.place === "home" ? text.delivered : text.handedOver, press(() => change({ number: order.number, status: "delivered" })), true),
      button(text.later, press(later)),
      button(text.newTime, () => { picker.hidden = false; picker.focus(); }),
    ), picker],
  });
}

async function showTag(order) {
  // On this computer's own address a phone could not open the tag, so use the Wi-Fi address if there is one.
  const local = location.hostname === "localhost";
  const address = local ? (await (await fetch("/api/address")).json()).address : "";
  const link = `${address || location.origin}/tag#${await packTag(order)}`;
  if (openTag !== order.number) return;
  const code = el("div");
  code.innerHTML = qrSvg(link);
  $("sheet").replaceChildren(el("article", { className: "label sheet" },
    el("h2", { textContent: `${text.tag} ${order.number}: ${written(order.item)}` }),
    code,
    el("p", { className: "soft", textContent: text.tagHelp }),
    el("div", { className: "row" },
      button(text.print, () => print(), true),
      button(text.open, () => open(link, "_blank")),
      button(text.close, () => { openTag = null; show(); }))));
}

/** The same question the voice asks, in the language of the screen. */
function question({ work, unclear }) {
  const vague = work.find((job) => unclear.startsWith(`${job}:`));
  return vague ? `${written(vague)}: ${text.howManyInches}` : text.whatWork;
}

function show() {
  learnEnglish();
  const now = new Date();
  const reminders = dueReminders(orders, now);
  $("reminders").replaceChildren(...(reminders.length ? [el("h2", { textContent: text.doNow })] : []),
    ...reminders.map((order) => showReminder(order, now)));

  $("draft").replaceChildren(...(draft ? [
    el("h2", { textContent: text.isThisRight }),
    label(draft, now, {
      extra: [
        draft.unclear && el("p", { className: "ask", textContent: question(draft) }),
        el("div", { className: "row" }, button(text.saveIt, press(saveDraft), true), button(text.dropIt, press(dropDraft))),
      ],
    }),
  ] : []));

  const tagged = orders.find((order) => order.number === openTag);
  if (tagged) showTag(tagged); else $("sheet").replaceChildren();

  const active = orders.filter((order) => order.status !== "delivered" || owed(order))
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.number - b.number);
  const today = active.filter((order) => order.due === dayOf(now) && order.status !== "delivered").length;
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
    ...(active.length ? [el("h2", { textContent: text.orders })] : []),
    ...active.map((order) => label(order, now, {
      extra: [order.tagOld && el("p", { className: "ask", textContent: text.tagOld }),
        order.work.length && order.status !== "delivered" && el("div", { className: "row" }, button(text.showTag, () => {
          openTag = order.number;
          orders = orders.map((one) => (one.number === order.number ? { ...one, tagOld: false } : one));
          save(); show();
          $("sheet").scrollIntoView({ behavior: "smooth" });
        }))],
    })));
}

function checkReminders() {
  const fresh = dueReminders(orders, new Date()).filter((order) => !announced.has(order.number));
  if (!fresh.length || busy) return;
  fresh.forEach((order) => announced.add(order.number));
  show();
  const reminder = fresh.map((order) => `याद दिला रही हूँ: ${order.customer}, ${order.item}${order.place === "home" ? ", घर पहुँचाना है" : ""}।`).join(" ");
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(text.title, { body: `${text.reminder}: ${fresh.map((order) => `${written(order.customer)}, ${written(order.item)}`).join("; ")}` });
  }
  tell(reminder);
}

chooseLanguage(language);
setInterval(checkReminders, 5_000);
checkReminders();
