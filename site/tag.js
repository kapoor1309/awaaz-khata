import { readDay, sayDay } from "/book.js";
import { startGarment } from "/pixel.js";
import { unpackTag } from "/tagdata.js";
import { LANGUAGES } from "/tagwords.js";
import { hush, listen, post, speak } from "/voice.js";

const $ = (id) => document.getElementById(id);
const done = new Set();
let tag;
let lines = [];
let garment;
let language = localStorage.getItem("tag-language");
if (!(language in LANGUAGES)) language = null;

async function say(text) {
  try {
    await speak(text, language ?? "hi-IN", () => garment.talk(true));
  } catch (error) { console.warn("Could not speak", error); }
  garment.talk(false);
}

function showJobs(shown, sure) {
  $("jobs").replaceChildren(...shown.map((line, i) => {
    const row = document.createElement("label");
    row.className = "label job";
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: done.has(i) });
    const text = Object.assign(document.createElement("span"), { textContent: line, lang: language ?? "hi" });
    // If a number did not survive translation, show the tailor's own words as well.
    if (!sure[i]) text.append(document.createElement("br"), Object.assign(document.createElement("small"), { className: "ask", textContent: tag.work[i] }));
    const play = Object.assign(document.createElement("button"), { type: "button", textContent: "▶" });
    play.setAttribute("aria-label", "सुनिए");
    play.addEventListener("click", () => say(line));
    const mark = () => { row.classList.toggle("done", box.checked); box.checked ? done.add(i) : done.delete(i); };
    box.addEventListener("change", mark);
    mark();
    row.append(box, text, play);
    return row;
  }));
}

function heading(item) {
  $("title").textContent = `${tag.number}: ${item}`;
  const code = language ?? "hi-IN";
  const day = readDay(tag.due);
  if (!day) return;
  $("due").textContent = /^(hi|en)/.test(code)
    ? sayDay(tag.due, new Date(), code.slice(0, 2))
    : day.toLocaleDateString(code.replace("od-", "or-"), { day: "numeric", month: "long" });
}

async function choose(code, aloud) {
  language = code;
  localStorage.setItem("tag-language", code);
  document.querySelectorAll("#languages button").forEach((b) => b.classList.toggle("main", b.dataset.code === code));
  $("all").hidden = true;
  showReply();
  $("jobs").textContent = "…";
  try {
    const result = await post("/api/translate", {
      lines: [{ kind: "item", text: tag.item }, ...tag.work.map((text) => ({ kind: "work", text }))], language: code,
    });
    if (language !== code) return;
    const [item, ...work] = result.lines;
    lines = work;
    heading(result.sure[0] ? item : tag.item);
    showJobs(lines, result.sure.slice(1));
    $("all").textContent = LANGUAGES[code].all;
    $("all").hidden = false;
    if (aloud) await say(lines.join("\n"));
  } catch (error) {
    console.warn(error);
    if (language === code) showJobs(tag.work, tag.work.map(() => true));
  }
}

$("all").addEventListener("click", () => say(lines.join("\n")));
$("languages").replaceChildren(...Object.entries(LANGUAGES).map(([code, { name }]) => {
  const b = Object.assign(document.createElement("button"), { textContent: name, lang: code });
  b.dataset.code = code;
  b.addEventListener("click", () => choose(code, true));
  return b;
}));

// Sending word back to the shop

let finished = false;
let listening = null;
let sending = false;
const words = () => LANGUAGES[language ?? "hi-IN"];

function showReply() {
  $("reply").hidden = !tag?.key;
  $("done").textContent = finished ? words().undone : words().done;
  $("done").classList.toggle("main", !finished);
  $("talk").classList.toggle("on", Boolean(listening));
  $("talk").querySelector("span").textContent = listening ? words().listening : sending ? "…" : words().talk;
}

/** Tells the shop, then says aloud what was passed on, so a mistake can be put right at once. */
async function send(what) {
  if (sending) return;
  sending = true;
  hush();
  showReply();
  let answer;
  try {
    const message = await what();
    const { kind } = message ? await post("/api/worker", { key: tag.key, ...message }) : { kind: "nothing" };
    if (kind === "done" || kind === "undone") finished = kind === "done";
    localStorage.setItem(`tag-finished-${tag.key}`, finished ? "yes" : "");
    answer = { done: "toldDone", undone: "toldUndone", message: "told", nothing: "again" }[kind];
  } catch (error) {
    console.warn(error);
    answer = "failed";
  }
  listening = null;
  sending = false;
  showReply();
  $("sent").textContent = words()[answer];
  await say(words()[answer]);
}

$("done").addEventListener("click", () => send(async () => ({ kind: finished ? "undone" : "done" })));
$("talk").addEventListener("click", () => {
  if (listening) return listening.stop();
  send(async () => {
    const spoken = language ?? "hi-IN";
    listening = await listen((loudness) => $("talk").style.setProperty("--loud", loudness));
    $("sent").textContent = "";
    showReply();
    const sound = await listening.sound;
    listening = null;
    showReply();
    const said = sound && (await post(`/api/hear?language=${spoken}`, sound)).words;
    return said && { words: said, language: spoken };
  });
});

try {
  tag = await unpackTag(location.hash.slice(1));
  garment = startGarment($("garment"), tag.item);
  heading(tag.item);
  finished = Boolean(tag.key && localStorage.getItem(`tag-finished-${tag.key}`));
  showReply();
  if (language) choose(language, false); else showJobs(tag.work, tag.work.map(() => true));
} catch {
  $("title").textContent = "यह टैग पढ़ा नहीं गया। दुकान से नया टैग माँगिए।";
  $("languages").hidden = true;
}
