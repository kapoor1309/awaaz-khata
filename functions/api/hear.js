import { BadRequest, callSarvam, handler } from "../sarvam.js";
import { spend } from "../limit.js";

// 30 seconds of 16 kHz sound, which is also the most Saaras accepts in one go.
const LARGEST = 16_000 * 2 * 30 + 44;

export const onRequestPost = handler(async (request, env) => {
  const sound = await request.arrayBuffer();
  if (sound.byteLength < 100 || sound.byteLength > LARGEST) throw new BadRequest("bad sound");
  await spend(env, request, sound.byteLength / 32_000);
  const form = new FormData();
  form.append("file", new Blob([sound], { type: "audio/wav" }), "speech.wav");
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  form.append("language_code", "hi-IN");
  return { words: (await callSarvam(env, "/speech-to-text", form)).transcript.trim() };
});
