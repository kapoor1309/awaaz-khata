import { spend } from "../limit.js";
import { addNote, requireKey } from "../notes.js";
import { BadRequest, handler, LANGUAGES, requireText } from "../sarvam.js";
import { inHindi, whatWorkerMeans } from "../worker.js";

/** The worker pressed a button ("done", "undone") or spoke. Passes it on to the shop. */
export const onRequestPost = handler(async (request, env) => {
  const { key, kind, words, language } = await request.json();
  requireKey(key);
  if (kind === "done" || kind === "undone") {
    await spend(env, request, 1);
    await addNote(env, { key, kind });
    return { kind };
  }
  if (!LANGUAGES.includes(language)) throw new BadRequest("bad language");
  const said = requireText(words, 500);
  await spend(env, request, 10);
  const [meant, hindi] = await Promise.all([
    whatWorkerMeans(env, said),
    inHindi(env, said, language),
  ]);
  if (meant !== "nothing") await addNote(env, { key, kind: meant, words: said, hindi });
  return { kind: meant };
});
