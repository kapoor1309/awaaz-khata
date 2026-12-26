import { notesFor, requireKey } from "../notes.js";
import { BadRequest, handler } from "../sarvam.js";

/** The shop asks what its workers have said since last time. */
export const onRequestPost = handler(async (request, env) => {
  const { keys, after } = await request.json();
  if (!Array.isArray(keys) || keys.length > 80 || !Number.isSafeInteger(after)) throw new BadRequest("bad request");
  return { notes: await notesFor(env, keys.map(requireKey), after) };
});
