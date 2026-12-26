import { numbersIn } from "./api/translate.js";
import { callSarvam } from "./sarvam.js";

const TASK = `A worker in an Indian tailor shop speaks to the tag on one garment they are stitching, in any Indian language.
Write two lines. First line: what they said, in plain English. Second line: one word, done, message or nothing.

done = the garment, the shirt, the stitching or the work is finished or ready.
message = anything else about the work: not finished, almost finished, will be finished later, one part done, something else ran out ("the thread is finished"), a problem, a question, a request.
nothing = a greeting, or nothing to do with the work.

Examples:
हो गया
It is done.
done

शर्ट रेडी है
The shirt is ready.
done

धागा खत्म हो गया
The thread has run out.
message

कॉलर हो गया, बाजू बाकी है
The collar is done, the sleeves are left.
message

कल हो जाएगा
It will be done tomorrow.
message`;

/** How likely it is, from 0 to 1, that the worker means the garment is finished. */
async function chanceItIsDone(env, words) {
  const { answers } = await callSarvam(env, "/v2/systemone", {
    model: "sarvam-prism",
    state: `The worker said: "${words}"`,
    questions: {
      meaning: {
        type: "choice",
        instructions: "A tailor shop worker speaks about the one garment they are stitching. What do they mean?",
        criteria: {
          done: "The garment, the stitching or all the work is finished or ready now",
          message: "Anything else about the work: not finished yet, almost finished, will be finished later, only one part done, " +
            "thread or material ran out, a problem, a question, a request",
          nothing: "A greeting or something that has nothing to do with the work",
        },
      },
    },
  });
  return answers.meaning.probabilities.done;
}

/** Two models read the same words. A garment is ready only if both say so; otherwise the tailor just hears the words. */
export async function whatWorkerMeans(env, words) {
  const [meant, chance] = await Promise.all([
    readMeaning(env, words),
    chanceItIsDone(env, words).catch((error) => { console.error(error); return 1; }),
  ]);
  return meant === "done" && chance < 0.6 ? "message" : meant;
}

/** done, message or nothing. Deciding straight away was often wrong; putting it in English first is not. */
async function readMeaning(env, words) {
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 200,
    messages: [{ role: "system", content: TASK }, { role: "user", content: words }],
  });
  const last = answer.choices[0].message.content.trim().toLowerCase().split("\n").at(-1);
  // A garment wrongly called ready is worse than one more message, so anything unexpected is a message.
  return last.match(/^\W*(done|message|nothing)\W*$/)?.[1] ?? "message";
}

const IN_HINDI = "A worker in an Indian tailor shop says something about a garment they are stitching. Translate it to simple everyday Hindi in Devanagari, " +
  "for the shop owner. Keep every number, question and detail. Add nothing. Output only the Hindi.";

/** The chat model knows this is about sewing. The translators turned a collar into a phone call, and cloth into skin. */
export async function inHindi(env, words, language) {
  if (language === "hi-IN") return words;
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 400,
    messages: [{ role: "system", content: IN_HINDI }, { role: "user", content: words }],
  });
  const hindi = answer.choices[0].message.content.trim();
  if (hindi && numbersIn(hindi) === numbersIn(words)) return hindi;
  return (await callSarvam(env, "/translate", {
    input: words, source_language_code: language, target_language_code: "hi-IN", model: "sarvam-translate:v1", mode: "formal",
  })).translated_text.trim();
}
