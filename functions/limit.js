// Sarvam credits cost money and the website is public, so each day has a budget.
// Costs are rough estimates in paise (100 paise = 1 rupee).
export const EACH_PERSON = 1_000;
export const EVERYONE = 15_000;

export class OverLimit extends Error {}

export async function spend(env, request, paise) {
  if (env.LOCAL) return;
  // Without the counter there is no protection, so refuse instead of spending freely.
  if (!env.DB) throw new Error("The usage counter is not connected");
  const cost = Math.max(1, Math.ceil(paise));
  const day = new Date().toISOString().slice(0, 10);
  if (await add(env, day, await nameless(env, request, day), cost) > EACH_PERSON) throw new OverLimit();
  const total = await add(env, day, "everyone", cost);
  if (total > EVERYONE) throw new OverLimit();
  if (total === cost) await env.DB.prepare("DELETE FROM usage WHERE day < ?").bind(day).run();
}

async function add(env, day, who, cost) {
  const row = await env.DB.prepare(
    "INSERT INTO usage (day, who, paise) VALUES (?, ?, ?) " +
    "ON CONFLICT (day, who) DO UPDATE SET paise = paise + excluded.paise RETURNING paise",
  ).bind(day, who, cost).first();
  return row.paise;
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
