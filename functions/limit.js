// Sarvam credits cost money and the website is public, so each day has a budget.
// Costs are rough estimates in paise (100 paise = 1 rupee).
// One spoken turn costs about half a rupee, so this is roughly 60 turns.
export const EACH_PERSON = 3_000;
export const EVERYONE = 25_000;

const ADD = "ON CONFLICT (day, who) DO UPDATE SET paise = paise + excluded.paise RETURNING paise";

export class OverLimit extends Error {}

export async function spend(env, request, paise) {
  if (env.LOCAL) return;
  // Without the counter there is no protection, so refuse instead of spending freely.
  if (!env.DB) throw new Error("The usage counter is not connected");
  const cost = Math.max(1, Math.ceil(paise));
  const day = new Date().toISOString().slice(0, 10);
  const who = await nameless(env, request, day);
  // Both counts go in one trip, because each trip to the database makes the person wait.
  // Someone over their own limit is not added to the total, or they could use up everyone's day.
  const [person, everyone] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO usage (day, who, paise) VALUES (?, ?, ?) ${ADD}`).bind(day, who, cost),
    env.DB.prepare(
      "INSERT INTO usage (day, who, paise) SELECT ?, 'everyone', ? " +
      `WHERE (SELECT paise FROM usage WHERE day = ? AND who = ?) <= ? ${ADD}`,
    ).bind(day, cost, day, who, EACH_PERSON),
  ]);
  if (person.results[0].paise > EACH_PERSON) throw new OverLimit();
  const total = everyone.results[0].paise;
  if (total > EVERYONE) throw new OverLimit();
  if (total === cost) await env.DB.prepare("DELETE FROM usage WHERE day < ?").bind(day).run();
}

/** Tells visitors apart for one day without keeping their address. */
async function nameless(env, request, day) {
  let address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  // One home can use endless IPv6 addresses, but they share the first half.
  if (address.includes(":")) address = address.split(":").slice(0, 4).join(":");
  const bytes = new TextEncoder().encode(`${env.SARVAM_API_KEY}|${day}|${address}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...hash.slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
