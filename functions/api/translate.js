import { BadRequest, callSarvam, handler, LANGUAGES, requireText } from "../sarvam.js";
import { spend } from "../limit.js";
import { plainWords } from "../tailorwords.js";

const NAMES = {
  "en-IN": "English",
  "bn-IN": "Bengali", "gu-IN": "Gujarati", "kn-IN": "Kannada", "ml-IN": "Malayalam", "mr-IN": "Marathi", "od-IN": "Odia",
  "pa-IN": "Punjabi", "ta-IN": "Tamil", "te-IN": "Telugu",
};

/** The numbers in a text, whichever Indian digits it uses. A wrong number ruins the cloth. */
export function numbersIn(text) {
  const plain = text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0);
    // Every Indian script keeps its digits 0 to 9 in a row, starting at ...6 in a block of 16.
    return code < 128 ? digit : String((code - 6) % 16);
  });
  return (plain.match(/\d+(?:[.,/]\d+)?/g) ?? []).sort().join(" ");
}

/** What to ask for each kind of text. One general request made it invent work out of a bare name. */
const REQUESTS = {
  name: (to) => `Write this Hindi name in the letters used for ${to}. Output only the name.`,
  item: (to) =>
    `The text is the name of one garment in Hindi. Translate it to ${to}, in that language's own script. ` +
    "Output only the garment's name, one to four words.",
};

/** Catches answers that were not translated, or that say much more than the text did. */
export function looksWrong(line, answer, language) {
  const words = (text) => text.split(/\s+/).length;
  const stillHindi = !["hi-IN", "mr-IN"].includes(language) && /\p{Script=Devanagari}/u.test(answer);
  return !answer || stillHindi || words(answer) > words(line) * 2 + 4 || numbersIn(answer) !== numbersIn(line);
}

export const onRequestPost = handler(async (request, env) => {
  const { lines, language } = await request.json();
  if (!LANGUAGES.includes(language)) throw new BadRequest("bad language");
  if (!Array.isArray(lines) || !lines.length || lines.length > 12) throw new BadRequest("bad lines");
  const clean = lines.map(({ kind, text }) => {
    if (kind !== "work" && !Object.hasOwn(REQUESTS, kind)) throw new BadRequest("bad kind");
    return { kind, text: requireText(text, 200) };
  });
  if (language === "hi-IN") return { lines: clean.map(({ text }) => text), sure: clean.map(() => true) };

  await spend(env, request, clean.length * 5);
  const answers = await Promise.all(clean.map((line) => translate(env, line, language)));
  return { lines: answers.map(({ text }) => text), sure: answers.map(({ sure }) => sure) };
});

const translator = (env, input, language, model) => callSarvam(env, "/translate", {
  input, source_language_code: "hi-IN", target_language_code: language, model, mode: "formal",
}).then((answer) => answer.translated_text.trim());

async function chat(env, { kind, text }, language) {
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 200,
    messages: [{ role: "system", content: REQUESTS[kind](NAMES[language]) }, { role: "user", content: text }],
  });
  return answer.choices[0].message.content.trim();
}

/** Work goes to Sarvam Translate: the chat model sometimes added numbers. Names and garments suit the chat model. */
async function translate(env, line, language) {
  const plain = plainWords(line.text);
  let result = line.kind === "work"
    ? await translator(env, plain, language, "sarvam-translate:v1")
    : await chat(env, line, language);
  if (looksWrong(line.text, result, language)) result = await translator(env, plain, language, "mayura:v1");
  if (language === "en-IN" && result) result = (result[0].toUpperCase() + result.slice(1)).replace(/\.$/, "");
  return { text: result, sure: !looksWrong(line.text, result, language) };
}
