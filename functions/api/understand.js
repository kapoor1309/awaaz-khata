import { BadRequest, callSarvam, handler, requireText } from "../sarvam.js";
import { spend } from "../limit.js";
import { whatSlipped } from "../slips.js";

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
    garments: {
      type: "array",
      description: "One entry for each garment. A shirt and trousers are two entries, even for the same customer.",
      items: {
        type: "object",
        properties: {
          item: text("The garment in Hindi letters, with colour if said: 'नीला सूट'"),
          work: { ...work, description: `${work.description.replace("Leave out", "Empty list")} "बटन लगाने हैं" and "चेन बदलनी है" are work.` },
          price: number("Rupees for this garment alone, only if said"),
          ready: { type: "boolean", description: "true only if this garment is already finished: 'रेडी है', 'तैयार है'. Its work is then an empty list." },
        },
        required: ["item", "work"],
      },
    },
    due: text("Day it must be ready or delivered, YYYY-MM-DD"),
    due_time: text("Time to deliver it or hand it over, HH:MM in 24 hours: '5 बजे डिलीवर करना है' is 17:00. Never the reminder's time."),
    place: { type: "string", enum: ["shop", "home"], description: "home if it must be taken to the customer" },
    remind_at: text("When to remind the tailor, YYYY-MM-DD HH:MM in 24 hours. Only if asked to be reminded: याद दिलाना, रिमाइंडर. A delivery time is not a reminder."),
    total_price: number("Rupees for all the garments together, only if one amount was said for all of them"),
    paid: number("Rupees already paid"),
  }, ["customer", "garments"]),
  tool("save_draft", "The tailor agrees that the unsaved draft is right: ठीक है, हाँ, सही है."),
  tool("drop_draft", "The tailor does not want the unsaved draft at all."),
  tool("change_order", "Change an order that is already saved. Give only what the tailor just said, and leave out everything else.", {
    numbers: {
      type: "array",
      items: { type: "number" },
      description: "Numbers from the list. Several only if the same thing happened to all of them: 'दोनों ले गया'. " +
        "For money from a customer, without a garment named, all the orders of that customer.",
    },
    status: {
      type: "string",
      enum: ["stitching", "ready", "delivered", "cancelled"],
      description: "Only if the tailor says it has already happened. A plan to deliver tomorrow is not a status. " +
        "cancelled removes the order: हटा दो, कैंसल, रद्द. stitching brings a removed order back.",
    },
    paid_now: number("Rupees the customer has paid now, as said. The amount still owed only if they paid all of it."),
    due: text("New day, YYYY-MM-DD"),
    due_time: text("New time to deliver it or hand it over, HH:MM in 24 hours"),
    remind_at: text("New reminder, YYYY-MM-DD HH:MM in 24 hours"),
    price: number("New full price"),
    work,
  }, ["numbers"]),
];

const PROMPT = `You are the order book of a small tailor shop in India. The tailor speaks Hindi or Hinglish.

- New work from a customer: call write_order at once with what you know, even if the day, price or work is missing. Do not ask first, and never ask where or how it will be delivered.
- A garment that has come in ("की पैंट है", "एक पैंट भी है") with something to be done is new work, even if that customer already has saved orders.
- One customer can bring several garments. Each is its own entry with its own work and price. A garment is never work.
- If another garment is added to the unsaved draft ("एक पैंट भी है"), call write_order with the garments already there and the new one.
- Something about a saved order changed (ready, delivered, paid, new day): change_order. If two orders could be meant, ask which one.
- To remove a saved order ("ऑर्डर हटा दो", "कैंसल हो गया"): change_order with status cancelled, at once. It can be brought back, so do not ask to confirm.
- A question about the orders: answer from the list below in one or two short spoken Hindi sentences. Use only the list: it is newer than what was said earlier. If it is not there, say so. Asked about a customer, tell about every order of theirs. The delivery time and the reminder are two different things in the list. Never give one for the other. If the one asked for is not there, say so.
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
  const ask = (toolChoice, without = "", note = "") => callSarvam(env, "/v2/chat/completions", {
    model: "sarvam-105b-conversations",
    temperature: 0,
    max_tokens: 900,
    // While a draft is open, "make it 2 inches" is about the draft and never about an old order.
    tools: TOOLS.filter(({ function: { name } }) => name !== without && (draft ? name !== "change_order" : !name.endsWith("_draft"))),
    tool_choice: toolChoice,
    messages: [
      {
        role: "system",
        content:
          `${PROMPT}\n\nNow: ${requireText(now, 300)}\n\nSaved orders:\n${orders || "none"}` +
          `\n\nUnsaved draft: ${draft || "none"}` +
          (draft ? "\nThe draft is for one customer. If the tailor names a different customer with a garment, call write_order with that new customer and only the new garment." +
            "\nUntil it is saved or dropped, saved orders cannot be changed. If asked to, say that the draft must be finished first." : "") +
          (note && `\n\nYour last try at the tailor's newest message was wrong. ${note} Write only what that message says.`),
      },
      // Counting: a garment in the talk before and in the list was counted twice, so only the list counts.
      ...(/कितने\s+(?:ऑर्डर|कपड़े|कपड़े)/.test(words) ? [] : earlier).map(({ who, said }) => ({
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
  if (!message.tool_calls?.length && !isQuestion && (claims.test(message.content ?? "") || (draft && /\d/.test(words)))) {
    ({ message } = (await ask("required")).choices[0]);
  }
  // "Shirt 700, trousers 800" is news about the draft. Saving then would lose the prices.
  if (message.tool_calls?.[0]?.function.name === "save_draft" && /\d/.test(words)) {
    ({ message } = (await ask("required", "save_draft")).choices[0]);
  }
  const call = message.tool_calls?.[0]?.function;
  if (call) {
    let details = JSON.parse(call.arguments || "{}");
    const before = draft ? JSON.parse(draft) : null;
    const slip = call.name === "write_order" && whatSlipped(details, words, before);
    if (slip) {
      const again = (await ask("required", "", slip.note)).choices[0].message.tool_calls?.[0]?.function;
      const second = again?.name === "write_order" ? JSON.parse(again.arguments || "{}") : null;
      const stillWrong = second ? whatSlipped(second, words, before) : slip;
      // Asking again is better than writing down a garment that nobody mentioned.
      if (stillWrong?.wrongGarment) return { action: "ask_garment", details: {} };
      details = second ?? details;
    }
    return { action: call.name, details };
  }
  return { action: "say", details: { text: (message.content ?? "").trim() } };
});
