// Plays one order from the tailor's mouth to the worker's ear. No microphone needed.
import { orderIcon, startGarment, startShop } from "/pixel.js";
import { qrSvg } from "/qr.js";
import { ORDER, STORY, VOICES } from "/story.js";
import { packTag } from "/tagdata.js";

const $ = (id) => document.getElementById(id);
const language = localStorage.getItem("awaaz-khata-language") === "hi" ? "hi" : "en";
const text = STORY[language];
const shop = startShop($("shop"));
const garment = startGarment($("garment"), ORDER.item);
const player = new Audio();
const link = `${location.origin}/tag#${await packTag(ORDER)}`;
let run = 0;
let skip = () => {};

function el(tag, options = {}, ...children) {
  const node = Object.assign(document.createElement(tag), options);
  node.append(...children);
  return node;
}

function scene(step, title, said, ...parts) {
  document.querySelectorAll("#steps li").forEach((one, i) => one.classList.toggle("on", i <= step));
  $("title").textContent = title;
  $("said").textContent = said;
  $("scene").replaceChildren(...parts);
  const worker = step === 3;
  $("shop").hidden = worker;
  $("garment").hidden = !worker;
  scrollTo({ top: 0 });
}

const bubble = ({ text: words, language: code }) => el("p", { className: "bubble", lang: code.slice(0, 2), textContent: words });

function card() {
  const { name, work, facts } = text.card;
  return el("article", { className: "label" }, orderIcon(ORDER.item), el("h3", { textContent: name }),
    el("ul", {}, el("li", { textContent: work })),
    el("div", { className: "facts" }, ...facts.map((fact) => el("span", { textContent: fact }))));
}

function tag() {
  const code = el("div");
  code.innerHTML = qrSvg(link);
  return el("article", { className: "label sheet" }, el("h2", { textContent: text.tag }), code, el("p", { className: "soft", textContent: text.tagNote }));
}

/** Ends when the voice ends or the person presses Next. */
async function play(name) {
  player.src = `/story/${name}.m4a`;
  const over = new Promise((resolve) => { skip = resolve; player.onended = resolve; });
  try {
    await player.play();
  } catch (error) {
    if (error.name === "NotAllowedError") throw error;
    // No sound, so leave time to read instead. Pressing Next also lands here.
    if (error.name !== "AbortError") setTimeout(skip, 6_000);
  }
  await over;
  player.pause();
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const STEPS = [
  { voice: "tailor", parts: () => [bubble(VOICES.tailor)], start: () => shop.mood("speaking") },
  { voice: "book", parts: () => [card()], start: () => shop.mood("listening") },
  { voice: "saved", parts: () => [tag()], start: () => { shop.mood("idle"); shop.orders([{ ...ORDER, status: "stitching" }]); }, rest: 3_500 },
  { voice: "worker", parts: () => [bubble(VOICES.worker)], start: () => garment.talk(true) },
];

async function story() {
  const mine = ++run;
  shop.orders([]);
  $("mic").textContent = text.next;
  $("mic").onclick = () => skip();
  try {
    for (const [i, { voice, parts, start, rest = 500 }] of STEPS.entries()) {
      scene(i, text.steps[i], text.said[i], ...parts());
      start();
      await play(voice);
      await Promise.race([pause(rest), new Promise((resolve) => { skip = resolve; })]);
      if (mine !== run) return;
    }
    end();
  } catch (error) {
    if (error.name !== "NotAllowedError") throw error;
    opening(); // The browser wants a press before it plays sound.
  } finally {
    garment.talk(false);
    shop.mood("idle");
  }
}

function button(name, click) {
  const node = el("button", { textContent: name });
  node.addEventListener("click", click);
  return node;
}

function opening() {
  scene(-1, text.title, text.intro, el("p", { className: "note", textContent: text.note }));
  $("mic").textContent = `▶ ${text.play}`;
  $("mic").onclick = story;
}

function end() {
  $("said").textContent = text.end;
  $("scene").append(el("div", { className: "row" }, button(text.openTag, () => open(link, "_blank")), button(text.again, story)),
    el("p", { className: "note", textContent: text.note }));
  $("mic").textContent = text.tryIt;
  $("mic").onclick = () => { location.href = "/"; };
}

document.documentElement.lang = language;
document.title = `${text.title}: Awaaz Khata`;
if (location.hash === "#play") story(); else opening();
