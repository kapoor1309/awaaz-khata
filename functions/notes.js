import { BadRequest } from "./sarvam.js";

// What workers told the shop. A tag's key is random, so only someone holding the tag can add to it.
// Only the key, the time and the worker's words are kept: no customer, garment or money.
const TABLE = "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, words TEXT NOT NULL, hindi TEXT NOT NULL)";
const INDEX = "CREATE INDEX IF NOT EXISTS notes_by_key ON notes (key, id)";
const KEPT = 30 * 24 * 60 * 60_000;
const MOST = 40; // For one tag, so that nobody can fill the database.

let ready;
const database = async (env) => {
  if (!env.DB) throw new Error("The database is not connected");
  await (ready ??= env.DB.batch([env.DB.prepare(TABLE), env.DB.prepare(INDEX)]).catch((error) => { ready = null; throw error; }));
  return env.DB;
};

export function requireKey(key) {
  if (typeof key !== "string" || !/^[\w-]{16}$/.test(key)) throw new BadRequest("bad key");
  return key;
}

export async function addNote(env, { key, kind, words = "", hindi = "" }) {
  const db = await database(env);
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM notes WHERE at < ?").bind(now - KEPT),
    db.prepare("INSERT INTO notes (key, at, kind, words, hindi) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM notes WHERE key = ?) < ?")
      .bind(key, now, kind, words, hindi, key, MOST),
  ]);
}

/** Everything newer than `after` for these tags, oldest first. */
export async function notesFor(env, keys, after) {
  if (!keys.length) return [];
  const db = await database(env);
  const { results } = await db.prepare(
    `SELECT id, key, at, kind, words, hindi FROM notes WHERE key IN (${keys.map(() => "?").join(",")}) AND id > ? ORDER BY id LIMIT 100`,
  ).bind(...keys, after).all();
  return results;
}
