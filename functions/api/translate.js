import { BadRequest, callSarvam, handler, LANGUAGES, requireText } from "../sarvam.js";
import { spend } from "../limit.js";

const NAMES = {
  "en-IN": "English",
  "bn-IN": "Bengali", "gu-IN": "Gujarati", "kn-IN": "Kannada", "mr-IN": "Marathi", "od-IN": "Odia",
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
  work: (to) =>
    `You translate a tailor's work instruction from Hindi to simple spoken ${to} for the worker who will stitch ` +
    "the garment. Words like गला, कमर and बाज़ू are parts of the garment, not of a body. Write it as an instruction " +
    "to do. Keep every number as the same digits (2 stays 2). Use that language's own script. " +
    "Add nothing that is not in the text. Output only the translation.",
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
    if (!Object.hasOwn(REQUESTS, kind)) throw new BadRequest("bad kind");
    return { kind, text: requireText(text, 200) };
  });
  if (language === "hi-IN") return { lines: clean.map(({ text }) => text), sure: clean.map(() => true) };

  await spend(env, request, clean.length * 5);
  const answers = await Promise.all(clean.map((line) => translate(env, line, language)));
  return { lines: answers.map(({ text }) => text), sure: answers.map(({ sure }) => sure) };
});

async function translate(env, { kind, text }, language) {
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 200,
    messages: [{ role: "system", content: REQUESTS[kind](NAMES[language]) }, { role: "user", content: text }],
  });
  let result = answer.choices[0].message.content.trim();
  if (looksWrong(text, result, language)) {
    // Mayura is slower, but it is made only for translating and does not add things.
    result = (await callSarvam(env, "/translate", {
      input: text, source_language_code: "hi-IN", target_language_code: language, model: "mayura:v1", mode: "formal",
    })).translated_text.trim();
  }
  if (language === "en-IN") result = (result[0].toUpperCase() + result.slice(1)).replace(/\.$/, "");
  return { text: result, sure: !looksWrong(text, result, language) };
}
