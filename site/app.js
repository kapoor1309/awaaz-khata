import {
  changeOrder, cleanDraft, dayOf, describeNow, describeOrders, dueReminders, owed, readBack, readDay, readStamp,
  sayDay, sayTime, stampOf, STATUS,
} from "/book.js";
import { drawTitle, orderIcon, startShop } from "/pixel.js";
import { qrSvg } from "/qr.js";
import { packTag } from "/tagdata.js";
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
drawTitle($("title"), "आवाज़ खाता");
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
const button = (text, click, main) => el("button", { textContent: text, click, className: main ? "main" : "" });

async function tell(text) {
  $("said").textContent = text;
  try {
    await speak(text, "hi-IN", () => shop.mood("speaking"));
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
  $("said").textContent = `आपने कहा: ${words}`;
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
    el("summary", { textContent: "जाँच: क्या सुना, क्या समझा" }),
    ...turnsKept().map((one) => el("div", { className: "turn" },
      el("div", { textContent: `सुना: ${one.heard}` }),
      el("code", { textContent: `${one.action} ${JSON.stringify(one.details)}` }),
      el("div", { textContent: `जवाब: ${one.reply}` })))));
}

// Talking

function micLooks(text, on) {
  $("mic").classList.toggle("on", Boolean(on));
  $("mic").querySelector("span").textContent = text;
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
    micLooks("सुन रही हूँ, बोलिए", true);
    const sound = await listening.sound;
    listening = null;
    micLooks("एक पल");
    shop.mood("thinking");
    const words = sound && (await post("/api/hear", sound)).words;
    reply = words ? await handle(words) : "कुछ सुनाई नहीं दिया। बटन दबाकर फिर से बोलिए।";
  } catch (error) {
    console.warn(error);
    reply = whatWentWrong(error);
  } finally {
    listening = null;
    busy = false;
    micLooks("बोलिए");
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
const EXAMPLES = [
  "नेहा का नीला सूट है, आस्तीन 2 इंच छोटी करनी है, कल घर पहुँचाना है, 500 रुपये",
  "राजू की काली पैंट की कमर थोड़ी ढीली करनी है",
];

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
    order.status && order.status !== "stitching" && el("span", { className: "ready", textContent: STATUS[order.status] }),
    order.due && el("span", {
      className: late ? "late" : "",
      textContent: `${sayDay(order.due, now)}${order.place === "home" ? ", घर पहुँचाना है" : ""}${late ? " (देर हो गई)" : ""}`,
    }),
    order.price ? el("span", { textContent: owed(order) ? `₹${owed(order)} बाकी` : "पैसे पूरे मिल गए" }) : "",
    remind && el("span", { textContent: `याद: ${sayDay(dayOf(remind), now)} ${sayTime(remind)}` }),
  );
}

function label(order, now, { extra = [], className = "" } = {}) {
  return el("article", { className: `label ${className}` },
    orderIcon(order.item),
    el("h3", {}, `${order.customer || "किसका?"}: ${order.item || "कौन सा कपड़ा?"}`,
      order.number && el("span", { className: "number", textContent: order.number })),
    order.work.length && el("ul", {}, ...order.work.map((job) => el("li", { textContent: job }))),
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
  picker.setAttribute("aria-label", "नया समय");
  picker.addEventListener("change", () => {
    if (readStamp(picker.value) > new Date()) tell(change({ number: order.number, remind_at: picker.value }));
  });
  return label(order, now, {
    className: "now",
    extra: [el("div", { className: "row" },
      button(order.place === "home" ? "पहुँचा दिया" : "दे दिया", press(() => change({ number: order.number, status: "delivered" })), true),
      button("10 मिनट बाद", press(later)),
      button("समय बदलें", () => { picker.hidden = false; picker.focus(); }),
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
    el("h2", { textContent: `टैग ${order.number}: ${order.item}` }),
    code,
    el("p", { className: "soft", textContent: "कारीगर इसे फ़ोन से स्कैन करे, तो काम उसकी भाषा में सुनाई देगा।" }),
    el("div", { className: "row" },
      button("छापें", () => print(), true),
      button("खोलकर देखें", () => open(link, "_blank")),
      button("बंद करें", () => { openTag = null; show(); }))));
}

function show() {
  const now = new Date();
  const reminders = dueReminders(orders, now);
  $("reminders").replaceChildren(...(reminders.length ? [el("h2", { textContent: "अभी करना है" })] : []),
    ...reminders.map((order) => showReminder(order, now)));

  $("draft").replaceChildren(...(draft ? [
    el("h2", { textContent: "यह लिख लूँ?" }),
    label(draft, now, {
      extra: [
        draft.unclear && el("p", { className: "ask", textContent: draft.unclear }),
        el("div", { className: "row" }, button("ठीक है, लिख लो", press(saveDraft), true), button("रहने दो", press(dropDraft))),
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
    ? [`${active.length} ऑर्डर`, today && `आज ${today} देने हैं`, total && `₹${total} बाकी`].filter(Boolean).join(", ")
    : "दर्ज़ी की दुकान की याददाश्त, आपकी आवाज़ में।";
  shop.orders(active);
  $("examples").replaceChildren(...(orders.length || draft ? [] : [
    el("p", { textContent: "बोलकर देखिए, या यहाँ से आज़माइए:" }),
    ...EXAMPLES.map((words) => button(words, () => tryExample(words))),
  ]));
  $("orders").replaceChildren(
    ...(undo ? [el("div", { className: "row" }, button("पिछला बदलाव वापस लें", press(() => {
      orders = undo; undo = null; save(); show(); return "वापस पहले जैसा कर दिया।";
    })))] : []),
    ...(active.length ? [el("h2", { textContent: "ऑर्डर" })] : []),
    ...active.map((order) => label(order, now, {
      extra: [order.tagOld && el("p", { className: "ask", textContent: "काम बदला है, नया टैग लगाइए।" }),
        order.work.length && order.status !== "delivered" && el("div", { className: "row" }, button("टैग दिखाएँ", () => {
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
  const text = fresh.map((order) => `याद दिला रही हूँ: ${order.customer}, ${order.item}${order.place === "home" ? ", घर पहुँचाना है" : ""}।`).join(" ");
  if ("Notification" in window && Notification.permission === "granted") new Notification("आवाज़ खाता", { body: text });
  tell(text);
}

show();
showHistory();
setInterval(checkReminders, 5_000);
checkReminders();
