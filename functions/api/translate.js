import { BadRequest, callSarvam, handler, LANGUAGES, requireText } from "../sarvam.js";
import { spend } from "../limit.js";

const NAMES = {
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

export const onRequestPost = handler(async (request, env) => {
  const { lines, language } = await request.json();
  if (!LANGUAGES.includes(language)) throw new BadRequest("bad language");
  if (!Array.isArray(lines) || !lines.length || lines.length > 12) throw new BadRequest("bad lines");
  const clean = lines.map((line) => requireText(line, 200));
  if (language === "hi-IN") return { lines: clean, sure: clean.map(() => true) };

  await spend(env, request, clean.length * 5);
  const translated = await Promise.all(clean.map((line) => translate(env, line, language)));
  return {
    lines: translated,
    sure: translated.map((line, i) => numbersIn(line) === numbersIn(clean[i])),
  };
});

/** Uses the big model because it knows that गला is a neckline here, and not a throat. */
async function translate(env, line, language) {
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 200,
    messages: [
      {
        role: "system",
        content:
          `You translate a tailor's work instruction from Hindi to simple spoken ${NAMES[language]} for the worker ` +
          "who will stitch the garment. Words like गला, कमर and बाज़ू are parts of the garment, not of a body. " +
          "Write it as an instruction to do. Keep every number as the same digits (2 stays 2). " +
          "Do not leave English words in English letters. Add nothing. Output only the translation, in its own script.",
      },
      { role: "user", content: line },
    ],
  });
  return answer.choices[0].message.content.trim();
}
