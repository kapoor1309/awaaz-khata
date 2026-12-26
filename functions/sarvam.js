import { OverLimit } from "./limit.js";

// Talks to Sarvam. The key stays on the server, so the browser never sees it.
const BASE = "https://api.sarvam.ai";

export const LANGUAGES = ["hi-IN", "en-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"];

export const getSarvam = (env, path) => callSarvam(env, path);

export async function callSarvam(env, path, body) {
  const isForm = !body || body instanceof FormData;
  const response = await fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: {
      "api-subscription-key": env.SARVAM_API_KEY,
      ...(isForm ? {} : { "Content-Type": "application/json" }),
    },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Sarvam ${path} ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

/** Wraps a handler so that a failure becomes a clean answer and not a crash. */
export function handler(work) {
  return async ({ request, env }) => {
    try {
      return Response.json(await work(request, env));
    } catch (error) {
      if (error instanceof BadRequest) return Response.json({ error: error.message }, { status: 400 });
      if (error instanceof OverLimit) return Response.json({ error: "limit" }, { status: 429 });
      console.error(error);
      return Response.json({ error: "sarvam" }, { status: 502 });
    }
  };
}

export class BadRequest extends Error {}

export function requireText(value, longest) {
  if (typeof value !== "string" || !value.trim() || value.length > longest) throw new BadRequest("bad text");
  return value.trim();
}
