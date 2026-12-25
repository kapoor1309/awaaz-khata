import { BadRequest, callSarvam, handler, requireText } from "../sarvam.js";
import { spend } from "../limit.js";

const text = (description) => ({ type: "string", description });
const number = (description) => ({ type: "number", description });
const tool = (name, description, properties, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

const work = {
  type: "array",
  items: { type: "string" },
  description:
    "What to stitch or alter, one short Hindi instruction each, with digits for numbers: 'आस्तीन 2 इंच छोटी करनी है'. " +
    "Only what the tailor said, and never the delivery. Leave out if no work was mentioned.",
};

const TOOLS = [
  tool("write_order", "Write a new order, or correct the unsaved draft. When correcting, repeat every detail that stays.", {
    customer: text("Customer's name in Hindi letters"),
    item: text("The garment in Hindi letters, with colour if said: 'नीला सूट'"),
    work,
    due: text("Day it must be ready or delivered, YYYY-MM-DD"),
    place: { type: "string", enum: ["shop", "home"], description: "home if it must be taken to the customer" },
    remind_at: text("When to remind the tailor, YYYY-MM-DD HH:MM in 24 hours. Only if asked for."),
    price: number("Full price in rupees"),
    paid: number("Rupees already paid"),
  }, ["customer", "item"]),
  tool("save_draft", "The tailor agrees that the unsaved draft is right: ठीक है, हाँ, सही है."),
  tool("drop_draft", "The tailor does not want the unsaved draft at all."),
  tool("change_order", "Change an order that is already saved. Give only what the tailor just said, and leave out everything else.", {
    number: number("The order's number from the list"),
    status: {
      type: "string",
      enum: ["stitching", "ready", "delivered"],
      description: "Only if the tailor says it has already happened. A plan to deliver tomorrow is not a status.",
    },
    paid_now: number("Rupees the customer has paid now, as said. The amount still owed only if they paid all of it."),
    due: text("New day, YYYY-MM-DD"),
    remind_at: text("New reminder, YYYY-MM-DD HH:MM in 24 hours"),
    price: number("New full price"),
    work,
  }, ["number"]),
];

const PROMPT = `You are the order book of a small tailor shop in India. The tailor speaks Hindi or Hinglish.

- New work from a customer: call write_order at once with what you know, even if details are missing. Do not ask first, and never ask where or how it will be delivered.
- Something about a saved order changed (ready, delivered, paid, new day): change_order. If two orders could be meant, ask which one.
- A question about the orders: answer from the list below in one or two short spoken Hindi sentences. Use only the list. If it is not there, say so.
- Never say that you wrote or changed something unless you call a tool.
- If you did not understand, ask one short question in Hindi.
- "कल" means tomorrow for work still to be done.
- A time without सुबह or शाम means shop hours: 3 बजे is 15:00.
- A reminder with a time but no day is on the day of the delivery. It must be in the future.
- Speak as a woman, politely, with आप. No lists, no symbols, no order numbers.`;

export const onRequestPost = handler(async (request, env) => {
  const { words, now, orders = "", draft = "", earlier = [] } = await request.json();
  if (typeof orders !== "string" || orders.length > 20_000) throw new BadRequest("bad orders");
  if (typeof draft !== "string" || draft.length > 3_000) throw new BadRequest("bad draft");
  if (!Array.isArray(earlier) || earlier.length > 6) throw new BadRequest("bad history");

  await spend(env, request, 10);
  const ask = (toolChoice) => callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 500,
    // While a draft is open, "make it 2 inches" is about the draft and never about an old order.
    tools: TOOLS.filter(({ function: { name } }) => (draft ? name !== "change_order" : !name.endsWith("_draft"))),
    tool_choice: toolChoice,
    messages: [
      {
        role: "system",
        content:
          `${PROMPT}\n\nNow: ${requireText(now, 300)}\n\nSaved orders:\n${orders || "none"}` +
          `\n\nUnsaved draft: ${draft || "none"}`,
      },
      ...earlier.map(({ who, said }) => ({
        role: who === "tailor" ? "user" : "assistant",
        content: requireText(said, 1_000),
      })),
      { role: "user", content: requireText(words, 1_500) },
    ],
  });
  let { message } = (await ask("auto")).choices[0];
  // It sometimes says "I am writing it down" without doing so. Then make it really do it.
  const claims = /लिख (रही|लेती|देती|लिया|दिया|लूँ|दूँ)|(कर|बदल) (दिया|दी|दिए)|delivered|डिलीवर हो|दर्ज/i;
  const isQuestion = /\?|क्या |कब |किन |किस|कितन|कौन|हुआ/.test(words);
  if (!message.tool_calls?.length && !isQuestion && claims.test(message.content ?? "")) {
    ({ message } = (await ask("required")).choices[0]);
  }
  const call = message.tool_calls?.[0]?.function;
  return call
    ? { action: call.name, details: JSON.parse(call.arguments || "{}") }
    : { action: "say", details: { text: (message.content ?? "").trim() } };
});
