import { BadRequest, callSarvam, handler, LANGUAGES } from "../sarvam.js";
import { spend } from "../limit.js";

// Bytes in one second of each kind of sound. Saaras accepts at most 30 seconds in one go.
const KINDS = {
  "audio/wav": { second: 32_000, name: "speech.wav" },
  "audio/webm": { second: 4_000, name: "speech.webm" },
};
const LONGEST = 30;

export const onRequestPost = handler(async (request, env) => {
  const type = request.headers.get("Content-Type");
  if (!Object.hasOwn(KINDS, type)) throw new BadRequest("bad sound");
  // The tailor speaks Hindi. A worker speaks the language chosen on the tag.
  const language = new URL(request.url).searchParams.get("language") ?? "hi-IN";
  if (!LANGUAGES.includes(language)) throw new BadRequest("bad language");
  const { second, name } = KINDS[type];
  const sound = await request.arrayBuffer();
  if (sound.byteLength < 100 || sound.byteLength > second * LONGEST * 1.5) throw new BadRequest("bad sound");
  await spend(env, request, Math.min(LONGEST, sound.byteLength / second));
  const form = new FormData();
  form.append("file", new Blob([sound], { type }), name);
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  form.append("language_code", language);
  return { words: (await callSarvam(env, "/speech-to-text", form)).transcript.trim() };
});
