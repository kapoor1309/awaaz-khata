import { BadRequest, callSarvam, handler, LANGUAGES, requireText } from "../sarvam.js";
import { spend } from "../limit.js";

export const onRequestPost = handler(async (request, env) => {
  const { text, language = "hi-IN" } = await request.json();
  if (!LANGUAGES.includes(language)) throw new BadRequest("bad language");
  const clean = requireText(text, 900);
  await spend(env, request, clean.length * 0.2);
  const answer = await callSarvam(env, "/text-to-speech", {
    text: clean,
    target_language_code: language,
    model: "bulbul:v4-flash",
    speaker: "ritu_hi_conversation",
  });
  return { wav: answer.audios[0] };
});
