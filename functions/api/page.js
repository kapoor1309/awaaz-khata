import { spend } from "../limit.js";
import { BadRequest, callSarvam, getSarvam, handler } from "../sarvam.js";
import { numbersIn } from "./translate.js";

const field = (description, type = "string") => ({ type, description });
const SCHEMA = {
  type: "object",
  properties: {
    orders: {
      type: "array",
      description: "Every order in a tailor's handwritten notebook, top to bottom. One row for each garment.",
      items: {
        type: "object",
        properties: {
          customer: field("Customer's name. If the line has a ditto mark or no name, the name from the line above."),
          garment: field("The garment with its colour, as written, for example नीली शर्ट"),
          work: field("The stitching work to be done, as written, with its size. Null if none"),
          price: field("Price in rupees", "number"),
          paid: field("Money already received (जमा, advance, adv, मिले). Null if none", "number"),
          paid_in_full: field("True if it says fully paid (पूरे मिले, paid)", "boolean"),
          delivery: field("Delivery date as written, for example 28 ता. Null if none"),
          crossed_out: field("True if the line is struck through", "boolean"),
        },
      },
    },
  },
};
const WORDS = ["customer", "garment", "work"];
const MOST_ROWS = 40;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A photo of a notebook page comes in, and the orders on it go out. The photo is not kept here. */
export const onRequestPost = handler(async (request, env) => {
  if (request.headers.get("Content-Type") !== "image/jpeg") throw new BadRequest("bad photo");
  const photo = await request.arrayBuffer();
  if (photo.byteLength < 1_000 || photo.byteLength > 4_000_000) throw new BadRequest("bad photo");
  await spend(env, request, 150);

  const form = new FormData();
  form.append("file", new Blob([photo], { type: "image/jpeg" }), "page.jpg");
  form.append("schema", JSON.stringify(SCHEMA));
  form.append("language", "hi-IN");
  const job = `/doc-ai/v1/job/${(await callSarvam(env, "/doc-ai/v1/job/extract", form)).job_id}`;
  let status;
  for (let tries = 0; tries < 30 && !/completed|failed|rejected/.test(status); tries++) {
    await wait(1_500);
    ({ status } = await getSarvam(env, `${job}/status`));
  }
  if (!/completed/.test(status)) throw new Error(`The page was not read: ${status}`);
  const { result, annotations } = await getSarvam(env, `${job}/results`);

  const rows = (result?.orders ?? []).slice(0, MOST_ROWS).map((order, i) => ({
    ...order,
    // What it could not read well, so that the tailor looks there first.
    unsure: Object.entries(annotations?.orders?.[i] ?? {}).filter(([name, { confidence }]) => order[name] != null && confidence < 0.7).map(([name]) => name),
  }));
  return { rows: await inDevanagari(env, rows) };
});

/** "Karan, blue jeans" becomes "करण, नीली जींस", because the voice and the tags work from Hindi. */
async function inDevanagari(env, rows) {
  const latin = [...new Set(rows.flatMap((row) => WORDS.map((name) => row[name])).filter((text) => /[a-z]/i.test(text ?? "")))];
  if (!latin.length) return rows;
  const answer = await callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 3_000,
    messages: [
      {
        role: "system",
        content: "These lines are from an Indian tailor's notebook: names, garments and stitching work, in English or in Hindi typed with English letters. " +
          "Write each line in everyday Hindi, in Devanagari, with Hindi words for colours and work: \"blue shirt\" is नीली शर्ट, \"2 inch short\" is 2 इंच छोटी. " +
          "Names keep their sound. Keep every number as digits. " +
          "Output the same number of lines, in the same order, each starting with its line number and a full stop, and nothing else.",
      },
      { role: "user", content: latin.map((text, i) => `${i + 1}. ${text}`).join("\n") },
    ],
  });
  const lines = new Map([...answer.choices[0].message.content.matchAll(/^(\d+)\.\s*(.+)$/gm)].map(([, n, text]) => [latin[n - 1], text.trim()]));
  const write = (text) => {
    const hindi = lines.get(text);
    return hindi && numbersIn(hindi) === numbersIn(text) ? hindi : text;
  };
  return rows.map((row) => ({ ...row, ...Object.fromEntries(WORDS.map((name) => [name, row[name] && write(row[name])])) }));
}
