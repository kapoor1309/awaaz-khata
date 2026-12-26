import { readDay, sayDay } from "/book.js";
import { startGarment } from "/pixel.js";
import { unpackTag } from "/tagdata.js";
import { post, speak } from "/voice.js";

const LANGUAGES = {
  "hi-IN": ["हिन्दी", "सब सुनिए"], "en-IN": ["English", "Listen to all"], "bn-IN": ["বাংলা", "সব শুনুন"], "gu-IN": ["ગુજરાતી", "બધું સાંભળો"],
  "mr-IN": ["मराठी", "सगळं ऐका"], "pa-IN": ["ਪੰਜਾਬੀ", "ਸਭ ਸੁਣੋ"], "od-IN": ["ଓଡ଼ିଆ", "ସବୁ ଶୁଣନ୍ତୁ"],
  "ta-IN": ["தமிழ்", "எல்லாம் கேளுங்கள்"], "te-IN": ["తెలుగు", "అన్నీ వినండి"], "kn-IN": ["ಕನ್ನಡ", "ಎಲ್ಲಾ ಕೇಳಿ"],
  "ml-IN": ["മലയാളം", "എല്ലാം കേൾക്കൂ"],
};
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
    $("all").textContent = LANGUAGES[code][1];
    $("all").hidden = false;
    if (aloud) await say(lines.join("\n"));
  } catch (error) {
    console.warn(error);
    if (language === code) showJobs(tag.work, tag.work.map(() => true));
  }
}

$("all").addEventListener("click", () => say(lines.join("\n")));
$("languages").replaceChildren(...Object.entries(LANGUAGES).map(([code, [name]]) => {
  const b = Object.assign(document.createElement("button"), { textContent: name, lang: code });
  b.dataset.code = code;
  b.addEventListener("click", () => choose(code, true));
  return b;
}));

try {
  tag = await unpackTag(location.hash.slice(1));
  garment = startGarment($("garment"), tag.item);
  heading(tag.item);
  if (language) choose(language, false); else showJobs(tag.work, tag.work.map(() => true));
} catch {
  $("title").textContent = "यह टैग पढ़ा नहीं गया। दुकान से नया टैग माँगिए।";
  $("languages").hidden = true;
}
